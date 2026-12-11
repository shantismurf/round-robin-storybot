// Keeping a running turn in step with its story: the timer jobs a turn needs for its mode, and
// what happens to a live turn when an admin changes the story's mode under it.
// See docs/plans/PLAN-turn-sync-on-mode-change.md.
import { getConfigValue, getTurnNumber, log, replaceTemplateVariables, discordTimestamp } from '../utilities.js';
import { getActiveThreadId } from '../storybot.js';
import { turnEndTimeFunction, turnReminderOffsetMs, postStoryThreadActivity } from './_turn.js';
import { loadActiveTurnContext, openTurnThread, refreshWelcomePost } from './_turnThread.js';
import { notifyTurnWriter } from './_writerNotice.js';
import { STORY_STATUS, TURN_STATUS, JOB_STATUS, STORY_MODE } from '../constants.js';

const HOUR_MS = 60 * 60 * 1000;

/**
 * When a timed turn's reminder fires: the same distance before the deadline as a full-length
 * turn would have it. For a deadline set just now this is start + reminder percentage, as it
 * always was. For a deadline that was kept or extended it moves with the deadline. Null when
 * that moment has already passed or no reminder is set.
 */
export function timedReminderAt(turnEndsAt, turnLengthHours, reminderTiming, now = Date.now()) {
  if (!turnEndsAt || !(reminderTiming > 0)) return null;
  const beforeDeadlineMs = turnLengthHours * HOUR_MS - turnReminderOffsetMs(turnLengthHours, reminderTiming, false);
  const at = new Date(new Date(turnEndsAt).getTime() - beforeDeadlineMs);
  return at.getTime() > now ? at : null;
}

/**
 * Cancels a turn's pending jobs and schedules the ones its mode needs: a timeout at the deadline
 * plus a one-off reminder for normal and quick, or the self-repeating reminder for slow.
 * The single home for this, used by NextTurn, Resume, Extend and a mode change.
 *
 * @param {object} turn - { turn_id, story_id, guild_id, discord_user_id, mode, turn_length_hours, reminder_timing }
 * @param {Date|null} turnEndsAt - the turn's deadline, null for slow mode
 * @returns {Array<{type: string, runAt: Date}>} the jobs scheduled, for logging
 */
export async function scheduleTurnJobs(connection, turn, turnEndsAt) {
  const turnId = turn.turn_id;
  await connection.execute(
    `UPDATE job SET job_status = ? WHERE turn_id = ? AND job_status = ?`,
    [JOB_STATUS.CANCELLED, turnId, JOB_STATUS.PENDING]
  );

  const base = { turnId, storyId: turn.story_id, guildId: turn.guild_id };
  const jobs = [];
  if (turn.mode === STORY_MODE.SLOW) {
    if (turn.reminder_timing > 0) {
      jobs.push({
        type: 'turnSlowReminder',
        runAt: new Date(Date.now() + turnReminderOffsetMs(turn.turn_length_hours, turn.reminder_timing, true)),
        payload: { ...base, writerUserId: turn.discord_user_id, reminderHours: turn.reminder_timing },
      });
    }
  } else if (turnEndsAt) {
    jobs.push({ type: 'turnTimeout', runAt: new Date(turnEndsAt), payload: base });
    const reminderAt = timedReminderAt(turnEndsAt, turn.turn_length_hours, turn.reminder_timing);
    if (reminderAt) {
      jobs.push({ type: 'turnReminder', runAt: reminderAt, payload: { ...base, writerUserId: turn.discord_user_id } });
    }
  }

  for (const job of jobs) {
    await connection.execute(
      `INSERT INTO job (job_type, payload, run_at, job_status, turn_id) VALUES (?, ?, ?, ?, ?)`,
      [job.type, JSON.stringify(job.payload), job.runAt, JOB_STATUS.PENDING, turnId]
    );
  }
  log(`scheduleTurnJobs: turn ${turnId} story ${turn.story_id} mode=${turn.mode} — ${jobs.map(j => `${j.type}@${j.runAt.toISOString()}`).join(', ') || 'no jobs'}`, { show: false });
  return jobs.map(({ type, runAt }) => ({ type, runAt }));
}

/**
 * The deadline a live turn has after its story moves from oldMode to newMode. Only a move to or
 * from Slow changes it (LeeAnn, 2026-12-09): into Slow there is no deadline, out of Slow there
 * is none to keep, so it gets a fresh full turn from now, the same as Resume. Every other move
 * keeps the deadline, and the admin moves it with Extend if they want to.
 */
export function deadlineAfterModeChange(oldMode, newMode, currentEndsAt, turnLengthHours) {
  if (newMode === STORY_MODE.SLOW) return null;
  if (oldMode === STORY_MODE.SLOW) return turnEndTimeFunction(turnLengthHours);
  return currentEndsAt ? new Date(currentEndsAt) : null;
}

/**
 * Brings a running turn in line with a story mode change saved from Manage Story: deadline and
 * timer jobs, the turn thread (opened when leaving Quick, welcome post edited otherwise), a
 * notice where the turn is happening and a notice to the writer. The story row already holds
 * the new mode. Does nothing when no turn is running. Never throws: Save has already landed.
 */
export async function applyModeChange(connection, guild, client, storyId, oldMode, newMode) {
  const guildName = guild?.name;
  try {
    const turn = await loadActiveTurnContext(connection, storyId, TURN_STATUS.ACTIVE);
    if (!turn) {
      log(`applyModeChange: story ${storyId} has no running turn, mode ${oldMode}→${newMode} needs no turn changes`, { show: false, guildName });
      return;
    }
    const guildId = turn.guild_id;
    const isPaused = turn.story_status === STORY_STATUS.PAUSED;
    const oldEndsAt = turn.turn_ends_at;

    const newEndsAt = deadlineAfterModeChange(oldMode, newMode, oldEndsAt, turn.turn_length_hours);
    if ((oldEndsAt ? new Date(oldEndsAt).getTime() : null) !== (newEndsAt ? newEndsAt.getTime() : null)) {
      await connection.execute(`UPDATE turn SET turn_ends_at = ? WHERE turn_id = ?`, [newEndsAt, turn.turn_id]);
    }
    turn.turn_ends_at = newEndsAt;
    turn.mode = newMode;

    // A paused story's jobs were cancelled at Pause, and Resume schedules them fresh for
    // whatever mode the story is in by then.
    if (!isPaused) await scheduleTurnJobs(connection, turn, newEndsAt);

    log(`Story mode changed with a live turn: story ${turn.title} (${storyId}), turn ${turn.turn_id}, writer ${turn.discord_display_name} (${turn.discord_user_id}), mode ${oldMode}→${newMode}, deadline ${oldEndsAt ? new Date(oldEndsAt).toISOString() : 'none'}→${newEndsAt ? newEndsAt.toISOString() : 'none'}${isPaused ? ', story paused so jobs wait for Resume' : ''}`, { show: true, guildName });

    // The turn thread. Leaving Quick: open one, since a quick turn never had one. Otherwise edit
    // the welcome post so its text, deadline and buttons match the new mode.
    let openedThread = false;
    if (!turn.thread_id && newMode !== STORY_MODE.QUICK) {
      try {
        const turnNumber = await getTurnNumber(connection, storyId);
        const thread = await openTurnThread(connection, guild, turn, turn.turn_id, turnNumber, newEndsAt);
        turn.thread_id = thread.id;
        openedThread = true;
        if (isPaused) await thread.setLocked(true).catch(err => log(`applyModeChange: could not lock new turn thread ${thread.id} on paused story ${storyId}: ${err?.message ?? err}`, { show: true, guildName }));
      } catch (err) {
        log(`applyModeChange: turn thread could not be opened for story ${turn.title} (${storyId}), turn ${turn.turn_id}: ${err?.stack ?? err}`, { show: true, guildName });
      }
    } else if (turn.thread_id) {
      await refreshWelcomePost(connection, guild, turn);
    }

    const instructionKey = newMode === STORY_MODE.QUICK ? 'txtModeChangedQuickInstructions'
      : newMode === STORY_MODE.SLOW ? 'txtModeChangedSlowInstructions' : 'txtModeChangedNormalInstructions';
    const modeKey = newMode === STORY_MODE.QUICK ? 'txtModeQuick' : newMode === STORY_MODE.SLOW ? 'txtModeSlow' : 'txtModeNormal';
    const cfg = await getConfigValue(connection, ['txtTurnThreadModeChanged', 'txtTurnModeChanged', instructionKey, modeKey], guildId);

    const tokens = {
      mode: cfg[modeKey],
      mode_instructions: replaceTemplateVariables(cfg[instructionKey], { story_id: turn.guild_story_id }),
    };
    // A paused turn gets a fresh deadline at Resume, which announces it, so none is shown here.
    if (newEndsAt && !isPaused) tokens.turn_end_time = discordTimestamp(newEndsAt.getTime(), 'F');

    // Where the turn is happening: the turn thread, or the story thread when there is none or the
    // thread was only just opened (its welcome post already says everything).
    const threadText = replaceTemplateVariables(cfg.txtTurnThreadModeChanged, tokens);
    let postedToTurnThread = false;
    if (turn.thread_id && !openedThread) {
      try {
        const thread = await guild.channels.fetch(turn.thread_id);
        await thread.send(threadText);
        postedToTurnThread = true;
      } catch (err) {
        log(`applyModeChange: turn thread notice failed for story ${storyId}, thread ${turn.thread_id}: ${err?.stack ?? err}`, { show: true, guildName });
      }
    }
    if (!postedToTurnThread) await postStoryThreadActivity(connection, guild, storyId, threadText);

    const linkThreadId = turn.thread_id || getActiveThreadId(turn);
    const writerText = replaceTemplateVariables(cfg.txtTurnModeChanged, {
      ...tokens,
      story_title: turn.title,
      turn_thread_link: `https://discord.com/channels/${guildId}/${linkThreadId}`,
    });
    try {
      await notifyTurnWriter(connection, guild, client, guildId, turn, writerText);
      log(`applyModeChange: writer ${turn.discord_display_name} (${turn.discord_user_id}) notified of mode ${newMode} on story ${storyId}`, { show: false, guildName });
    } catch (err) {
      log(`applyModeChange: writer notice failed for story ${storyId}, user ${turn.discord_user_id}: ${err?.stack ?? err}`, { show: true, guildName });
    }
  } catch (err) {
    log(`applyModeChange failed for story ${storyId}, mode ${oldMode}→${newMode}: ${err?.stack ?? err}`, { show: true, guildName });
  }
}
