import { MessageType, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { getConfigValue, getTurnNumber, log, replaceTemplateVariables, discordTimestamp } from '../utilities.js';
import { resolveFeedChannelId } from './_metadata.js';
import { getActiveThreadId } from '../storybot.js';
import { updateStoryStatusMessage } from './_storyStatus.js';
import { openTurnThread } from './_turnThread.js';
import { scheduleTurnJobs } from './_turnRetime.js';
import { notifyTurnClosed } from './_writerNotice.js';
import { STORY_STATUS, TURN_STATUS, JOB_STATUS, WRITER_STATUS, STORY_MODE, ENTRY_STATUS } from '../constants.js';
import { IS_STARTER_STORY_SQL, readStarterTutorial, pickTutorialWriter } from './_starterTutorial.js';
import { playStrangerTurn } from './_strangerTurn.js';

/**
 * Selects the next writer based on story order type.
 * Called from NextTurn and job-runner (delay activation path).
 */
export async function PickNextWriter(connection, storyId) {
  log(`PickNextWriter: entry storyId=${storyId}`, { show: false });
  // Check for admin-designated next writer override. The same query asks whether this is a
  // server's starter story, so an ordinary story pays nothing extra for the tutorial check.
  const [overrideRows] = await connection.execute(
    `SELECT next_writer_id, ${IS_STARTER_STORY_SQL} AS is_starter,
            (SELECT sw_status FROM story_writer WHERE story_writer_id = story.next_writer_id) AS next_writer_status
     FROM story WHERE story_id = ?`,
    [storyId, storyId]
  );
  // Guided starter story: while the stranger is still in it, the pen only goes between the
  // stranger and the admin who ran setup (story/_starterTutorial.js).
  if (overrideRows[0]?.is_starter) {
    const tutorial = await readStarterTutorial(connection, storyId);
    if (tutorial) {
      const tutorialWriterId = await pickTutorialWriter(connection, storyId, tutorial);
      if (tutorialWriterId) return tutorialWriterId;
      overrideRows[0].next_writer_id = null;
    }
  }
  if (overrideRows[0]?.next_writer_id) {
    const overrideId = overrideRows[0].next_writer_id;
    await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ?`, [storyId]);
    // They may have paused, left or been removed since they were set
    if (overrideRows[0].next_writer_status === WRITER_STATUS.ACTIVE) return overrideId;
    log(`PickNextWriter: Next Writer ${overrideId} for story ${storyId} is no longer active (status ${overrideRows[0].next_writer_status}), picking by story order instead`, { show: true });
  }

  // Get the most recent turn to determine who just went
  // (turn is already ended by the time PickNextWriter is called, so don't filter by status)
  // Order by turn_id (auto-increment) rather than started_at for reliable sequencing
  const [lastTurn] = await connection.execute(
    `SELECT t.turn_id, sw.story_writer_id FROM turn t
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE sw.story_id = ?
     ORDER BY t.turn_id DESC LIMIT 1`,
    [storyId]
  );
  const currentWriterId = lastTurn.length > 0 ? lastTurn[0].story_writer_id : null;
  const currentTurnId = lastTurn.length > 0 ? lastTurn[0].turn_id : null;

  // Get story order type
  const [storyData] = await connection.execute(
    `SELECT story_order_type FROM story WHERE story_id = ?`,
    [storyId]
  );
  const story_order_type = storyData[0]?.story_order_type;

  if (story_order_type === 2) {
    const [allWriters] = await connection.execute(
      `SELECT story_writer_id FROM story_writer WHERE story_id = ? AND sw_status = ?`,
      [storyId, WRITER_STATUS.ACTIVE]
    );
    if (allWriters.length === 0) return null;
    if (!currentWriterId) {
      return allWriters[Math.floor(Math.random() * allWriters.length)].story_writer_id;
    }

    // Find the current writer's previous turn
    const [prevTurnRows] = await connection.execute(
      `SELECT turn_id FROM turn
       WHERE story_writer_id = ? AND turn_id < ?
       ORDER BY turn_id DESC LIMIT 1`,
      [currentWriterId, currentTurnId]
    );
    const prevTurnId = prevTurnRows[0]?.turn_id ?? 0;

    // Writers who have already had a turn started in this cycle
    const [usedWriterRows] = await connection.execute(
      `SELECT DISTINCT sw.story_writer_id FROM turn t
       JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
       WHERE sw.story_id = ? AND t.turn_id > ? AND t.turn_id <= ?`,
      [storyId, prevTurnId, currentTurnId]
    );
    const usedIds = new Set(usedWriterRows.map(r => r.story_writer_id));

    // Eligible: active writers not yet in this cycle, excluding the current writer
    const eligible = allWriters.filter(w =>
      w.story_writer_id !== currentWriterId && !usedIds.has(w.story_writer_id)
    );

    // Within a normal cycle, pick randomly from eligible writers
    if (eligible.length > 0) {
      return eligible[Math.floor(Math.random() * eligible.length)].story_writer_id;
    }

    // Cycle reset — exclude the most recently-turned writers from the reset pool so
    // the same writers don't dominate the start of each new cycle. excludeCount scales
    // at ~25% of group size (ceil(n * 0.25), minimum 1). At 1–4 writers this is 1,
    // meaning only the finalized writer is excluded — identical to previous behavior.
    // The finalized writer is always most-recent so always lands in the excluded group;
    // the safety filter below is a belt-and-suspenders guard.
    const n = allWriters.length;
    const excludeCount = Math.max(1, Math.ceil(n * 0.25));

    const [recencyRows] = await connection.execute(
      `SELECT sw.story_writer_id, MAX(t.turn_id) AS last_turn_id
       FROM story_writer sw
       LEFT JOIN turn t ON t.story_writer_id = sw.story_writer_id
       WHERE sw.story_id = ? AND sw.sw_status = ?
       GROUP BY sw.story_writer_id`,
      [storyId, WRITER_STATUS.ACTIVE]
    );

    // Sort most-recent first; treat NULL (never gone) as 0 so new joiners always land in the pool
    recencyRows.sort((a, b) => (b.last_turn_id ?? 0) - (a.last_turn_id ?? 0));

    // Drop top excludeCount entries, then safety-filter the finalized writer
    const fairPool = recencyRows
      .slice(excludeCount)
      .filter(r => r.story_writer_id !== currentWriterId);

    // Edge-case fallback: if fairPool is empty use the single longest-waiting eligible writer
    const pool = fairPool.length > 0
      ? fairPool
      : recencyRows.filter(r => r.story_writer_id !== currentWriterId).slice(-1);

    if (pool.length === 0) return currentWriterId;
    return pool[Math.floor(Math.random() * pool.length)].story_writer_id;
  }

  // For Random and Fixed: fetch active writers
  const [writers] = await connection.execute(
    `SELECT story_writer_id FROM story_writer WHERE story_id = ? AND sw_status = ? ORDER BY writer_order ASC`,
    [storyId, WRITER_STATUS.ACTIVE]
  );
  if (writers.length === 0) return null;
  if (!currentWriterId) {
    return writers[0].story_writer_id;
  }

  // Random (type 1) — exclude previous writer unless they're the only one
  if (story_order_type === 1) {
    const eligible = writers.filter(w => w.story_writer_id !== currentWriterId);
    const pool = eligible.length > 0 ? eligible : writers;
    return pool[Math.floor(Math.random() * pool.length)].story_writer_id;
  }

  // Fixed order (type 3) — strict sequential rotation by writer_order
  const currentIndex = writers.findIndex(w => w.story_writer_id === currentWriterId);
  const nextIndex = (currentIndex + 1) % writers.length;
  return writers[nextIndex].story_writer_id;
}

/**
 * Creates a new turn for the given writer.
 * Cancels any pending jobs for the current active turn, inserts a turn record,
 * schedules timeout/reminder jobs, creates a thread (normal mode), and posts notifications.
 */
export async function NextTurn(connection, interaction, storyWriterId, { deferAnnouncement = false } = {}) {
  log(`NextTurn: entry storyWriterId=${storyWriterId}`, { show: false, guildName: interaction?.guild?.name });
  const guild_id = interaction.guild.id;
  try {

    // Get story and writer info
    const [writerInfo] = await connection.execute(
      `SELECT sw.story_id, sw.discord_user_id, sw.discord_display_name, sw.turn_privacy, sw.notification_prefs,
              s.mode, s.turn_length_hours, s.story_thread_id, s.restricted_thread_id, s.story_turn_privacy, s.title,
              s.reminder_timing, s.guild_id, s.guild_story_id, s.show_authors, s.rating
       FROM story_writer sw
       JOIN story s ON sw.story_id = s.story_id
       WHERE sw.story_writer_id = ?`,
      [storyWriterId]
    );

    if (writerInfo.length === 0) {
      throw new Error('Writer not found');
    }

    const writer = writerInfo[0];

    // The guided starter story's stranger writes under the bot's own id. Its turns are played by
    // the bot (story/_strangerTurn.js): no turn thread, no timer and no DM to itself.
    const botUserId = interaction.client?.user?.id ?? interaction.guild?.client?.user?.id;
    if (botUserId && String(writer.discord_user_id) === botUserId) {
      return playStrangerTurn(connection, interaction, { ...writer, story_writer_id: storyWriterId }, { deferAnnouncement });
    }

    // Cancel any pending jobs for the story's current active turn before starting the next one
    const [activeTurnRows] = await connection.execute(
      `SELECT turn_id FROM turn WHERE story_writer_id IN (
         SELECT story_writer_id FROM story_writer WHERE story_id = ?
       ) AND turn_status = ? LIMIT 1`,
      [writer.story_id, TURN_STATUS.ACTIVE]
    );
    if (activeTurnRows.length > 0) {
      await connection.execute(
        `UPDATE job SET job_status = ? WHERE turn_id = ? AND job_status = ?`,
        [JOB_STATUS.CANCELLED, activeTurnRows[0].turn_id, JOB_STATUS.PENDING]
      );
    }

    const isSlowMode = writer.mode === STORY_MODE.SLOW;

    // Insert turn record — slow mode has no deadline (turn_ends_at stays NULL). Computed once
    // here and threaded through every display below: this value IS the turn's deadline, and the
    // second Date.now() further down produced a timestamp a few hundred milliseconds off the one
    // written to the DB.
    const turnEndsAt = isSlowMode ? null : turnEndTimeFunction(writer.turn_length_hours);
    const [turnResult] = await connection.execute(
      `INSERT INTO turn (story_writer_id, started_at, turn_ends_at, turn_status) VALUES (?, NOW(), ?, ?)`,
      [storyWriterId, turnEndsAt, TURN_STATUS.ACTIVE]
    );

    const turnId = turnResult.insertId;
    log(`NextTurn: created turn ${turnId} for writer ${storyWriterId} (${writer.discord_display_name}) story ${writer.story_id} mode=${writer.mode}`, { show: false, guildName: interaction?.guild?.name });

    // Timer jobs for the turn's mode: shared with Resume, Extend and a mode change so the four
    // can't drift apart (story/_turnRetime.js).
    await scheduleTurnJobs(connection, { ...writer, turn_id: turnId }, turnEndsAt);

    let threadId = null;

    const turnNumber = await getTurnNumber(connection, writer.story_id);
    log(`Turn started: story ${writer.title} (${writer.story_id}), turn ${turnNumber} (id ${turnId}), writer ${writer.discord_display_name} (${writer.discord_user_id}), mode=${writer.mode}, ends ${turnEndsAt ? turnEndsAt.toISOString() : 'no timer'}`, { show: true, guildName: interaction?.guild?.name });

    if (writer.mode === STORY_MODE.QUICK) {
      // Quick mode — feed announcement, no turn thread
      await handleQuickModeNotification(connection, interaction, writer, guild_id, turnEndsAt);
    } else {
      // Normal and Slow mode — create turn thread on the feed channel
      const thread = await openTurnThread(connection, interaction.guild, writer, turnId, turnNumber, turnEndsAt);
      threadId = thread.id;
      await handleWriterNotification(connection, interaction, writer, threadId, guild_id, turnEndsAt);
    }

    // Update status embed then post the turn-start line — order matters in the story thread.
    // Takes its own connection: a caller that runs NextTurn inside a transaction has released
    // that connection by the time a deferred announcement runs.
    const announce = (conn) => updateStoryStatusMessage(conn, interaction.guild, writer.story_id)
      .then(async () => {
        const cfgKey = isSlowMode ? 'txtStoryThreadTurnStartSlow' : 'txtStoryThreadTurnStart';
        const template = await getConfigValue(conn, cfgKey, guild_id);
        let msg = template
          .replace('[turn_number]', turnNumber)
          .replace('[writer_name]', writer.discord_display_name);
        if (!isSlowMode && turnEndsAt) {
          const unixTs = Math.floor(turnEndsAt.getTime() / 1000);
          msg = msg
            .replace('[turn_end_full]', `<t:${unixTs}:F>`)
            .replace('[turn_end_relative]', `<t:${unixTs}:R>`);
        }
        return postStoryThreadActivity(conn, interaction.guild, writer.story_id, msg);
      })
      .catch(err => log(`NextTurn: status/activity post failed for story ${writer.story_id}: ${err?.stack ?? err}`, { show: true, guildName: interaction?.guild?.name }));

    // Deferred: the caller posts the finished entry to the story thread first, then runs
    // announce(), so the turn-start line can't land between the entry's pages.
    if (deferAnnouncement) {
      log(`NextTurn: announcement deferred to caller for story ${writer.story_id} turn ${turnId}`, { show: false, guildName: interaction?.guild?.name });
    } else {
      announce(connection);
    }

    return {
      success: true,
      turnId,
      threadId,
      announce: deferAnnouncement ? announce : null
    };

  } catch (error) {
    log(`NextTurn failed: ${error}`, { show: true, guildName: interaction?.guild?.name });
    return {
      success: false,
      error: 'Failed to create turn'
    };
  }
}

/**
 * Post a short activity message to the story's active thread. Safe to fire-and-forget.
 */
export async function postStoryThreadActivity(connection, guild, storyId, message) {
  try {
    const [rows] = await connection.execute(
      `SELECT story_thread_id, restricted_thread_id, rating FROM story WHERE story_id = ?`, [storyId]
    );
    if (!rows[0]) return;
    const activeThreadId = getActiveThreadId(rows[0]);
    if (!activeThreadId) return;
    const thread = await guild.channels.fetch(activeThreadId).catch(() => null);
    if (thread) await thread.send(message);
  } catch (err) {
    log(`Could not post activity to story thread ${storyId}: ${err}`, { show: true, guildName: guild?.name });
  }
}

/**
 * Delete a turn/story thread and also remove the "started a thread" system
 * message Discord posts in the parent channel when the thread was created.
 * Safe to await directly — errors from the announcement deletion are swallowed
 * so the thread deletion always proceeds.
 */
export async function deleteThreadAndAnnouncement(thread) {
  log(`deleteThreadAndAnnouncement: entry threadId=${thread.id}`, { show: false, guildName: thread?.guild?.name });
  try {
    const parent = thread.parent ?? await thread.guild.channels.fetch(thread.parentId).catch(() => null);
    if (parent) {
      const messages = await parent.messages.fetch({ around: thread.id, limit: 5 }).catch(() => null);
      if (messages) {
        const announcement = messages.find(m => m.type === MessageType.ThreadCreated && m.thread?.id === thread.id);
        if (announcement) await announcement.delete().catch(() => {});
      }
    }
  } catch {} // never block thread deletion
  await thread.delete();
}

// How long a closed turn thread stays up, locked and archived with a countdown, before it is
// deleted. Deleting the thread a writer is looking at makes the Discord client jump them to
// another thread, often the next writer's new one (LeeAnn, 2026-12-20). A short wait lets the
// new thread land in the sidebar while they are still reading the old one. Kept under a minute
// because the countdown is a Discord relative timestamp, which did not visibly tick at 60 seconds.
const THREAD_CLOSE_DELAY_MS = 45 * 1000;
// The job is only a backup for a restart during the wait, so it runs after the in-process timer.
const THREAD_CLOSE_BACKUP_DELAY_MS = 2 * 60 * 1000;

/**
 * endTurnThread — the one place a turn thread is disposed of after its turn ends, by any means
 * (finalize, pass, skip, timeout, pause, removal, close). Call it AFTER the next turn has been
 * opened, so the new thread exists before the old one goes.
 * - Unsaved writer content (and no entrySaved/forceDelete): kept 24h with a Delete Now button.
 * - Otherwise: locked and archived with a countdown post, deleted after THREAD_CLOSE_DELAY_MS.
 * entrySaved: the writer's posts are already in the story (Finalize), so skip the draft check.
 * forceDelete: the writer chose Delete over the 24h preserve on Pass.
 * Returns the 24h delete time when a draft is kept, or null otherwise (no draft to point at).
 * Safe to call with a null/undefined threadId.
 */
export async function endTurnThread(connection, guild, threadId, writerDiscordUserId, guildId, { forceDelete = false, entrySaved = false } = {}) {
  log(`endTurnThread: entry threadId=${threadId} writer=${writerDiscordUserId} forceDelete=${forceDelete} entrySaved=${entrySaved}`, { show: false, guildName: guild?.name });
  if (!threadId) return null;
  try {
    const thread = await guild.channels.fetch(threadId).catch(() => null);
    if (!thread) return null;
    if (!forceDelete && !entrySaved) {
      const messages = await thread.messages.fetch({ limit: 50 });
      const hasContent = messages.some(m => !m.author.bot && m.author.id === String(writerDiscordUserId));
      if (hasContent) {
        const deleteAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        const [scheduleMsg, btnDeleteLabel] = await Promise.all([
          getConfigValue(connection, 'txtThreadScheduledDelete', guildId),
          getConfigValue(connection, 'btnDeleteNow', guildId)
        ]);
        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`story_thread_delete_now_${threadId}`)
            .setLabel(btnDeleteLabel)
            .setStyle(ButtonStyle.Danger)
        );
        await thread.send({ content: replaceTemplateVariables(scheduleMsg, { relative_timestamp: discordTimestamp(deleteAt, 'R') }), components: [row] });
        await connection.execute(
          `INSERT INTO job (job_type, payload, run_at, job_status) VALUES (?, ?, ?, ?)`,
          ['threadDelete', JSON.stringify({ threadId, guildId }), deleteAt, JOB_STATUS.PENDING]
        );
        await renameThreadPendingDeletion(connection, thread, threadId, guildId);
        log(`endTurnThread: thread ${threadId} has draft content — scheduled delete at ${deleteAt.toISOString()}`, { show: true, guildName: guild?.name });
        return deleteAt;
      }
    }
    await closeThreadAfterCountdown(connection, thread, guildId);
    return null;
  } catch (err) {
    log(`endTurnThread failed for thread ${threadId}: ${err?.stack ?? err}`, { show: true, guildName: guild?.name });
    return null;
  }
}

/**
 * Posts the deletion countdown in a finished turn thread, locks and archives it, and deletes it
 * after THREAD_CLOSE_DELAY_MS. A threadDelete job is queued a little later as a backup in case
 * the bot restarts during the wait. Whichever runs second finds no thread and does nothing.
 */
async function closeThreadAfterCountdown(connection, thread, guildId) {
  const guildName = thread.guild?.name;
  const deleteAt = new Date(Date.now() + THREAD_CLOSE_DELAY_MS);
  const scheduleMsg = await getConfigValue(connection, 'txtThreadScheduledDelete', guildId);
  await thread.send(replaceTemplateVariables(scheduleMsg, { relative_timestamp: discordTimestamp(deleteAt, 'R') }))
    .catch(err => log(`closeThreadAfterCountdown: countdown post failed for thread ${thread.id}: ${err?.message ?? err}`, { show: true, guildName }));
  await thread.setLocked(true).catch(err => log(`closeThreadAfterCountdown: lock failed for thread ${thread.id}: ${err?.message ?? err}`, { show: true, guildName }));
  await thread.setArchived(true).catch(err => log(`closeThreadAfterCountdown: archive failed for thread ${thread.id}: ${err?.message ?? err}`, { show: true, guildName }));
  await connection.execute(
    `INSERT INTO job (job_type, payload, run_at, job_status) VALUES (?, ?, ?, ?)`,
    ['threadDelete', JSON.stringify({ threadId: thread.id, guildId }), new Date(Date.now() + THREAD_CLOSE_BACKUP_DELAY_MS), JOB_STATUS.PENDING]
  );
  log(`closeThreadAfterCountdown: thread ${thread.id} locked and archived, delete at ${deleteAt.toISOString()} (backup job queued)`, { show: true, guildName });
  setTimeout(async () => {
    const live = await thread.guild.channels.fetch(thread.id).catch(() => null);
    if (!live) {
      log(`closeThreadAfterCountdown: thread ${thread.id} already gone at countdown end`, { show: false, guildName });
      return;
    }
    await deleteThreadAndAnnouncement(live)
      .then(() => log(`closeThreadAfterCountdown: deleted thread ${thread.id}`, { show: true, guildName }))
      .catch(err => log(`closeThreadAfterCountdown: delete failed for thread ${thread.id}, backup job will retry: ${err?.message ?? err}`, { show: true, guildName }));
  }, THREAD_CLOSE_DELAY_MS);
}

/**
 * Marks a preserved draft thread's title with the "pending deletion" status token
 * (same [status] slot the pause/resume flow uses). Without this, a thread skipped
 * or reassigned back to the same writer creates a new turn thread with the exact
 * same title as the old preserved one, since both derive from the same template.
 */
async function renameThreadPendingDeletion(connection, thread, threadId, guildId) {
  try {
    const [rows] = await connection.execute(
      `SELECT sw.discord_display_name, s.story_id, s.guild_story_id
       FROM turn t
       JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
       JOIN story s ON s.story_id = sw.story_id
       WHERE t.thread_id = ?`,
      [threadId]
    );
    if (!rows[0]) return;
    const { discord_display_name, story_id, guild_story_id } = rows[0];
    const [turnNumber, txtPendingDeletion, threadTitleTemplate] = await Promise.all([
      getTurnNumber(connection, story_id),
      getConfigValue(connection, 'txtPendingDeletion', guildId),
      getConfigValue(connection, 'txtTurnThreadTitle', guildId)
    ]);
    const newTitle = replaceTemplateVariables(threadTitleTemplate, {
      story_id: guild_story_id,
      storyTurnNumber: turnNumber,
      'user display name': discord_display_name,
      status: txtPendingDeletion
    });
    await thread.setName(newTitle);
  } catch (err) {
    log(`renameThreadPendingDeletion failed for thread ${threadId}: ${err?.stack ?? err}`, { show: true, guildName: thread?.guild?.name });
  }
}

/**
 * endTurnGuarded — atomically ends a turn only if it's still active, and cancels
 * its pending jobs. The UPDATE's own WHERE clause is the concurrency guard: if two
 * callers race to end the same turn (e.g. finalize vs. timeout), only the first
 * UPDATE affects a row — the second sees affectedRows === 0 and must back off
 * instead of re-running PickNextWriter/NextTurn a second time.
 * Returns true if this call ended the turn, false if it was already ended.
 */
export async function endTurnGuarded(connection, turnId) {
  const [result] = await connection.execute(
    `UPDATE turn SET turn_status = ?, ended_at = NOW() WHERE turn_id = ? AND turn_status = ?`,
    [TURN_STATUS.ENDED, turnId, TURN_STATUS.ACTIVE]
  );
  if (result.affectedRows !== 1) return false;
  await connection.execute(
    `UPDATE job SET job_status = ? WHERE turn_id = ? AND job_status = ?`,
    [JOB_STATUS.CANCELLED, turnId, JOB_STATUS.PENDING]
  );
  return true;
}

/**
 * closeStoryInternals — the state changes true of every story close regardless of
 * why it happened (manual /story close, an auto-close on last-writer-departure, or
 * an admin delete): end any still-active turn, cancel every pending job tied to the
 * story's turns, flip story_status, retitle any existing thread(s) to the closed
 * title, and refresh the status message. Always silent — callers that want a public
 * "story closed" announcement (close.js) post it themselves afterward.
 */
export async function closeStoryInternals(connection, ctx, storyId) {
  const guildId = ctx.guild.id;

  const [activeTurnRows] = await connection.execute(
    `SELECT t.turn_id FROM turn t JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE sw.story_id = ? AND t.turn_status = ?`,
    [storyId, TURN_STATUS.ACTIVE]
  );
  if (activeTurnRows.length > 0) {
    await endTurnGuarded(connection, activeTurnRows[0].turn_id);
  }

  // Belt-and-suspenders: endTurnGuarded above only cancels the active turn's own jobs.
  // Catch anything else still pending against any of this story's turns (e.g. a job
  // whose turn was already ended by another path moments earlier).
  await connection.execute(
    `UPDATE job j JOIN turn t ON j.turn_id = t.turn_id JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     SET j.job_status = ? WHERE sw.story_id = ? AND j.job_status = ?`,
    [JOB_STATUS.CANCELLED, storyId, JOB_STATUS.PENDING]
  );

  await connection.execute(`UPDATE story SET story_status = ?, closed_at = NOW() WHERE story_id = ?`, [STORY_STATUS.CLOSED, storyId]);

  const [storyRows] = await connection.execute(
    `SELECT guild_story_id, title, story_thread_id, restricted_thread_id FROM story WHERE story_id = ?`,
    [storyId]
  );
  const story = storyRows[0];
  const threadIds = story ? [story.story_thread_id, story.restricted_thread_id].filter(Boolean) : [];
  if (threadIds.length > 0) {
    const [threadTitleTemplate, txtClosed] = await Promise.all([
      getConfigValue(connection, 'txtStoryThreadTitle', guildId),
      getConfigValue(connection, 'txtClosed', guildId)
    ]);
    const updatedTitle = threadTitleTemplate
      .replace('[story_id]', story.guild_story_id)
      .replace('[inputStoryTitle]', story.title)
      .replace('[story_status]', txtClosed);
    for (const threadId of threadIds) {
      try {
        const thread = await ctx.guild.channels.fetch(threadId);
        if (thread) await thread.setName(updatedTitle);
      } catch (err) {
        log(`closeStoryInternals: could not retitle thread ${threadId} for story ${storyId}: ${err}`, { show: false, guildName: ctx.guild?.name });
      }
    }
  }

  await updateStoryStatusMessage(connection, ctx.guild, storyId).catch(err =>
    log(`closeStoryInternals: status message update failed for story ${storyId}: ${err?.stack ?? err}`, { show: true, guildName: ctx.guild?.name })
  );
}

/**
 * departWriter — the shared core of a writer permanently leaving a story (admin
 * remove, self leave via the manage panel, or a Discord guild-leave/ban sweep):
 * end their active turn if any (24h-preserving the draft like skip/timeout do),
 * flip sw_status, and either close the story (if they were the last active
 * writer) or advance to the next one. Callers keep their own confirmation UI and
 * reply text — this only performs the state change and its Discord side-effects.
 */
// notifyWriter: true when an admin removed the writer, so they hear their turn was closed.
// A writer leaving on their own knows already.
// departedStatus: WRITER_STATUS.REMOVED when an admin or the creator removed them, which bars them
// from rejoining. Leaving and the server-departure sweep keep the default LEFT, which doesn't.
export async function departWriter(connection, ctx, storyId, writerId, discordUserId, { notifyWriter = false, departedStatus = WRITER_STATUS.LEFT } = {}) {
  const [activeTurnRows] = await connection.execute(
    `SELECT turn_id, thread_id FROM turn WHERE story_writer_id = ? AND turn_status = ?`,
    [writerId, TURN_STATUS.ACTIVE]
  );
  const [remainingRows] = await connection.execute(
    `SELECT COUNT(*) as count FROM story_writer WHERE story_id = ? AND sw_status = ? AND story_writer_id != ?`,
    [storyId, WRITER_STATUS.ACTIVE, writerId]
  );
  const isLastWriter = remainingRows[0].count === 0;

  let turnEnded = false;
  let endedThreadId = null;
  if (activeTurnRows.length > 0) {
    const { turn_id: turnId, thread_id: threadId } = activeTurnRows[0];
    turnEnded = await endTurnGuarded(connection, turnId);
    if (turnEnded) endedThreadId = threadId;
  }

  await connection.execute(`UPDATE story_writer SET sw_status = ?, left_at = NOW() WHERE story_writer_id = ?`, [departedStatus, writerId]);
  log(`departWriter: writer ${writerId} (user ${discordUserId}) departed story ${storyId} as ${departedStatus === WRITER_STATUS.REMOVED ? 'removed' : 'left'}, by user ${ctx.user?.id ?? 'system'}`, { show: true, guildName: ctx.guild?.name });

  // Not Next Writer any more, even if they rejoin before the next turn
  await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ? AND next_writer_id = ?`, [storyId, writerId]);

  let nextWriterId = null;
  let statusRefreshed = false;
  if (isLastWriter) {
    await closeStoryInternals(connection, ctx, storyId);
    statusRefreshed = true;
  } else if (turnEnded) {
    nextWriterId = await PickNextWriter(connection, storyId);
    if (nextWriterId) {
      const result = await NextTurn(connection, ctx, nextWriterId);
      if (result.success) {
        statusRefreshed = true;
      } else {
        log(`departWriter: NextTurn failed after writer ${writerId} departed story ${storyId} — story has no active turn: ${result.error}`, { show: true, guildName: ctx.guild?.name, hub: true });
      }
    } else {
      log(`departWriter: no eligible next writer after writer ${writerId} departed story ${storyId} — story has no active turn`, { show: true, guildName: ctx.guild?.name, hub: true });
    }
  }

  // The old thread closes after the next turn opens, so the new thread exists before it goes
  if (turnEnded) {
    const threadDeleteAt = endedThreadId
      ? await endTurnThread(connection, ctx.guild, endedThreadId, discordUserId, ctx.guild.id)
      : null;
    if (notifyWriter) {
      await notifyTurnClosed(connection, ctx.guild, ctx.client, storyId, discordUserId, endedThreadId, threadDeleteAt, { actorId: ctx.user?.id });
    }
  }

  // closeStoryInternals and a successful NextTurn already refresh the status post as part of
  // their own flow — every other path (writer wasn't on the active turn, or advancing it failed)
  // needs an explicit refresh so a removal is always reflected immediately.
  if (!statusRefreshed) {
    await updateStoryStatusMessage(connection, ctx.guild, storyId).catch(err =>
      log(`departWriter: status message update failed for story ${storyId}: ${err?.stack ?? err}`, { show: true, guildName: ctx.guild?.name })
    );
  }

  return { turnEnded, isLastWriter, nextWriterId };
}

/**
 * Build a synthetic context object that satisfies the guild/client usage
 * in NextTurn and announcements without a real Discord interaction.
 * Shared by job-runner.js and any other non-interaction-driven caller.
 */
export async function buildSyntheticContext(client, guildId) {
  const guild = await client.guilds.fetch({ guild: guildId, force: true });
  await guild.roles.fetch(); // populate roles cache for thread membership checks
  return { guild, client };
}

/**
 * skipActiveTurn — ends a turn as a skip and cancels its pending jobs. Shared by the admin Skip
 * and Reassign turn actions. Returns false when the turn had already ended.
 * The caller closes the thread with endTurnThread AFTER opening the next turn, so the new thread
 * exists before the old one goes. endTurnThread keeps a draft for 24 hours (a writer lost their
 * entry to an outright delete here, 2026-11-23).
 */
export async function skipActiveTurn(connection, guild, turnId) {
  log(`skipActiveTurn: entry turnId=${turnId}`, { show: false, guildName: guild?.name });
  const ended = await endTurnGuarded(connection, turnId);
  if (!ended) {
    log(`skipActiveTurn: turn ${turnId} already ended — skipping thread cleanup and turn advance`, { show: true, guildName: guild?.name });
    return false;
  }
  return true;
}

/**
 * Returns a Date for when a turn of the given length will end.
 */
export function turnEndTimeFunction(turnLengthHours) {
  return new Date(Date.now() + (turnLengthHours * 60 * 60 * 1000));
}

/**
 * Milliseconds from a turn's start until its reminder fires. Normal and quick mode schedule it as
 * a percentage of the turn length; slow mode has no deadline to take a percentage of, so its
 * reminder_timing is a flat number of hours that re-schedules itself on each fire.
 *
 * One definition because this arithmetic had been written out three times — once for the job row
 * and twice for the "your reminder is at" token in a notification — and a reader had to compare
 * them character by character to confirm they agreed.
 */
export function turnReminderOffsetMs(turnLengthHours, reminderTiming, isSlowMode) {
  return isSlowMode
    ? reminderTiming * 60 * 60 * 1000
    : turnLengthHours * (reminderTiming / 100) * 60 * 60 * 1000;
}

// ---------------------------------------------------------------------------
// Private helpers — not exported
// ---------------------------------------------------------------------------

async function handleQuickModeNotification(connection, interaction, writer, guild_id, turnEndsAt) {
  log(`handleQuickModeNotification: entry storyId=${writer.story_id} (${writer.title}) writerId=${writer.discord_user_id} (${writer.discord_display_name})`, { show: false, guildName: interaction?.guild?.name });
  const discordTimestamp = `<t:${Math.floor(turnEndsAt.getTime() / 1000)}:F>`;

  // Send notification to writer using the active story thread as the link
  await handleWriterNotification(connection, interaction, writer, getActiveThreadId(writer), guild_id, turnEndsAt);

  // Post feed announcement to the appropriate channel (restricted if M/E rated)
  const txtQuickModeTurnStart = await getConfigValue(connection, 'txtQuickModeTurnStart', guild_id);
  const feedMessage = txtQuickModeTurnStart
    .replace('[story_id]', writer.guild_story_id)
    .replace('[story_title]', writer.title)
    .replace('[current_writer]', writer.discord_display_name)
    .replace('[turn_end_date]', discordTimestamp);

  const storyFeedChannelId = await resolveFeedChannelId(connection, guild_id, writer.rating ?? 'NR');
  const channel = await interaction.guild.channels.fetch(storyFeedChannelId);
  await channel.send(feedMessage);
  log(`Quick mode turn announced in feed channel ${storyFeedChannelId}: story ${writer.title} (${writer.story_id}), writer ${writer.discord_display_name} (${writer.discord_user_id})`, { show: true, guildName: interaction?.guild?.name });
}

async function handleWriterNotification(connection, interaction, writer, linkToThreadId, guild_id, turnEndsAt) {
  log(`handleWriterNotification: entry writerId=${writer.discord_user_id} (${writer.discord_display_name}) prefs=${writer.notification_prefs} mode=${writer.mode}`, { show: false, guildName: interaction?.guild?.name });
  const linkToUse = linkToThreadId || writer.story_thread_id;
  const threadUrl = `https://discord.com/channels/${guild_id}/${linkToUse}`;
  const modeKey = writer.mode === STORY_MODE.QUICK ? 'Quick' : writer.mode === STORY_MODE.SLOW ? 'Slow' : 'Normal';
  const isSlowMode = writer.mode === STORY_MODE.SLOW;

  const tokenMap = {
    turn_thread_link: threadUrl,
    story_title: writer.title,
  };

  // The turn's actual deadline, passed in from where the turn row was written, rather than
  // recomputed from the story's length — the two drifted by however long the inserts took, and
  // after a mid-turn length edit a recomputation disagrees with the DB outright.
  if (!isSlowMode && turnEndsAt) {
    tokenMap.relative_end_time = discordTimestamp(turnEndsAt.getTime(), 'R');
  }

  if (writer.reminder_timing > 0) {
    const reminderMs = turnReminderOffsetMs(writer.turn_length_hours, writer.reminder_timing, isSlowMode);
    tokenMap.relative_reminder_time = discordTimestamp(Date.now() + reminderMs, 'R');
  }

  function applyTokens(text) {
    return replaceTemplateVariables(text, tokenMap);
  }

  if (writer.notification_prefs === 'mention') {
    const txtKey = `txtMentionTurnStart${modeKey}`;
    const txt = applyTokens(await getConfigValue(connection, txtKey, guild_id));
    const feedChannelId = await resolveFeedChannelId(connection, guild_id, writer.rating ?? 'NR');
    const channel = await interaction.guild.channels.fetch(feedChannelId);
    await channel.send(`<@${writer.discord_user_id}> ${txt}`);
    log(`Writer notified of turn by feed mention: ${writer.discord_display_name} (${writer.discord_user_id}), story ${writer.title} (${writer.story_id})`, { show: true, guildName: interaction?.guild?.name });
  } else {
    const dmKey = `txtDMTurnStart${modeKey}`;
    const txt = applyTokens(await getConfigValue(connection, dmKey, guild_id));
    try {
      const user = await interaction.client.users.fetch(writer.discord_user_id);
      await user.send(txt);
      log(`Writer notified of turn by DM: ${writer.discord_display_name} (${writer.discord_user_id}), story ${writer.title} (${writer.story_id})`, { show: true, guildName: interaction?.guild?.name });
    } catch (dmError) {
      log(`handleWriterNotification: turn start DM failed for ${writer.discord_display_name} (${writer.discord_user_id}), story ${writer.title} (${writer.story_id}), falling back to feed mention: ${dmError?.message}`, { show: true, guildName: interaction?.guild?.name });
      const mentionKey = `txtMentionTurnStart${modeKey}`;
      const mentionTxt = applyTokens(await getConfigValue(connection, mentionKey, guild_id));
      const feedChannelId = await resolveFeedChannelId(connection, guild_id, writer.rating ?? 'NR');
      const channel = await interaction.guild.channels.fetch(feedChannelId);
      await channel.send(`<@${writer.discord_user_id}> ${mentionTxt}`);
    }
  }
}
