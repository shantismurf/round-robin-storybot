import { getConfigValue, log, replaceTemplateVariables, getTurnNumber, discordTimestamp } from '../utilities.js';
import { PickNextWriter, NextTurn, turnEndTimeFunction } from './_turn.js';
import { loadActiveTurnContext, refreshWelcomePost, wakeThread } from './_turnThread.js';
import { scheduleTurnJobs } from './_turnRetime.js';
import { updateStoryStatusMessage } from './_storyStatus.js';
import { isRestricted } from './_metadata.js';
import { getActiveThreadId, StoryJoin } from '../storybot.js';
import { postStoryThreadActivity } from './_turn.js';
import { notifyTurnWriter } from './_writerNotice.js';
import { STORY_STATUS, TURN_STATUS, JOB_STATUS, STORY_MODE, WRITER_STATUS } from '../constants.js';

export async function applyPauseActions(connection, interaction, state) {
  const [activeTurnRows] = await connection.execute(
    `SELECT t.turn_id, t.thread_id, sw.discord_display_name
     FROM turn t
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE sw.story_id = ? AND t.turn_status = ?`,
    [state.storyId, TURN_STATUS.ACTIVE]
  );
  if (activeTurnRows.length === 0) return;

  const { turn_id: turnId, thread_id: threadId, discord_display_name } = activeTurnRows[0];

  await connection.execute(
    `UPDATE job SET job_status = ? WHERE turn_id = ? AND job_status = ?`,
    [JOB_STATUS.CANCELLED, turnId, JOB_STATUS.PENDING]
  );

  if (!threadId) return;

  try {
    const thread = await interaction.guild.channels.fetch(threadId);
    if (!thread) return;

    const [turnNumber, txtPaused, threadTitleTemplate] = await Promise.all([
      getTurnNumber(connection, state.storyId),
      getConfigValue(connection, 'txtPaused', state.guildId),
      getConfigValue(connection, 'txtTurnThreadTitle', state.guildId),
    ]);
    const pausedTitle = replaceTemplateVariables(threadTitleTemplate, {
      story_id: state.guildStoryId,
      storyTurnNumber: turnNumber,
      'user display name': discord_display_name,
      status: txtPaused,
    });

    await wakeThread(thread);
    await thread.setName(pausedTitle);
    await thread.setLocked(true);
  } catch (err) {
    log(`Could not lock turn thread on pause (story ${state.storyId}): ${err}`, { show: true, guildName: interaction?.guild?.name });
  }

  try {
    const [storyInfo] = await connection.execute(
      `SELECT story_thread_id, restricted_thread_id FROM story WHERE story_id = ?`, [state.storyId]
    );
    if (storyInfo[0]) {
      const activeThreadId = (isRestricted(state.rating) && storyInfo[0].restricted_thread_id)
        ? storyInfo[0].restricted_thread_id : storyInfo[0].story_thread_id;
      if (activeThreadId) {
        const storyThread = await interaction.guild.channels.fetch(activeThreadId).catch(() => null);
        if (storyThread) {
          const [txtPaused, titleTemplate] = await Promise.all([
            getConfigValue(connection, 'txtPaused', state.guildId),
            getConfigValue(connection, 'txtStoryThreadTitle', state.guildId)
          ]);
          await wakeThread(storyThread);
          await storyThread.setName(
            titleTemplate.replace('[story_id]', state.guildStoryId).replace('[inputStoryTitle]', state.title).replace('[story_status]', txtPaused)
          );
        }
      }
    }
  } catch (err) {
    log(`Could not update story thread title on pause (story ${state.storyId}): ${err}`, { show: true, guildName: interaction?.guild?.name });
  }
}

export async function applyResumeActions(connection, interaction, state) {
  const liveTurn = await loadActiveTurnContext(connection, state.storyId, TURN_STATUS.ACTIVE);
  const activeTurnRows = liveTurn ? [liveTurn] : [];

  try {
    const [storyInfo] = await connection.execute(
      `SELECT story_thread_id, restricted_thread_id FROM story WHERE story_id = ?`, [state.storyId]
    );
    if (storyInfo[0]) {
      const activeThreadId = (isRestricted(state.rating) && storyInfo[0].restricted_thread_id)
        ? storyInfo[0].restricted_thread_id : storyInfo[0].story_thread_id;
      if (activeThreadId) {
        const storyThread = await interaction.guild.channels.fetch(activeThreadId).catch(() => null);
        if (storyThread) {
          const [txtActive, titleTemplate] = await Promise.all([
            getConfigValue(connection, 'txtActive', state.guildId),
            getConfigValue(connection, 'txtStoryThreadTitle', state.guildId)
          ]);
          await wakeThread(storyThread);
          await storyThread.setName(replaceTemplateVariables(titleTemplate, {
            story_id: state.guildStoryId,
            inputStoryTitle: state.title,
            story_status: txtActive,
          }));
        }
      }
    }
  } catch (err) {
    log(`Could not update story thread title on resume (story ${state.storyId}): ${err}`, { show: true, guildName: interaction?.guild?.name });
  }

  if (activeTurnRows.length === 0) {
    const nextWriterId = await PickNextWriter(connection, state.storyId);
    if (nextWriterId) {
      const turnResult = await NextTurn(connection, interaction, nextWriterId);
      if (!turnResult.success) {
        log(`applyResumeActions: NextTurn failed for story ${state.storyId} — story has no active turn: ${turnResult.error}`, { show: true, guildName: interaction?.guild?.name, hub: true });
      }
    } else {
      log(`applyResumeActions: no eligible next writer for story ${state.storyId} on resume — story has no active turn`, { show: true, guildName: interaction?.guild?.name, hub: true });
    }
    return;
  }

  const activeTurn = activeTurnRows[0];
  // Mode and turn length come from the saved story, not the manage panel's state, which can hold
  // a staged mode change that hasn't been saved yet.
  const isSlowMode = activeTurn.mode === STORY_MODE.SLOW;

  let newTurnEndsAt = null;
  let newEndTimestamp = null;
  if (!isSlowMode) {
    newTurnEndsAt = turnEndTimeFunction(activeTurn.turn_length_hours);
    await connection.execute(
      `UPDATE turn SET turn_ends_at = ? WHERE turn_id = ?`,
      [newTurnEndsAt, activeTurn.turn_id]
    );
    newEndTimestamp = discordTimestamp(newTurnEndsAt.getTime(), 'F');
  }
  activeTurn.turn_ends_at = newTurnEndsAt;
  // Cancels the jobs left from before the pause and schedules the mode's own (story/_turnRetime.js).
  await scheduleTurnJobs(connection, activeTurn, newTurnEndsAt);

  if (activeTurn.thread_id) {
    try {
      const thread = await interaction.guild.channels.fetch(activeTurn.thread_id);
      if (thread) {
        const turnNumber = await getTurnNumber(connection, state.storyId);
        const threadTitleTemplate = await getConfigValue(connection, 'txtTurnThreadTitle', state.guildId);
        // replaceTemplateVariables also strips the title's optional {? ([status])?} block, which
        // the old chained .replace() calls left in the thread name as literal text.
        const newTitle = replaceTemplateVariables(threadTitleTemplate, {
          story_id: state.guildStoryId,
          storyTurnNumber: turnNumber,
          'user display name': activeTurn.discord_display_name,
        });
        await wakeThread(thread);
        await thread.setName(newTitle);
        await thread.setLocked(false);
        const txtTurnThreadResumed = await getConfigValue(connection, 'txtTurnThreadResumed', state.guildId);
        await thread.send(replaceTemplateVariables(txtTurnThreadResumed, { turn_end_time: newEndTimestamp ?? '—' }));
      }
    } catch (err) {
      log(`Could not unlock turn thread on resume (story ${state.storyId}): ${err}`, { show: true, guildName: interaction?.guild?.name });
    }
  }

  // After the block above, because Discord also refuses edits to a post in an archived thread.
  await refreshWelcomePost(connection, interaction.guild, activeTurn);

  // Story thread line, every mode. Quick mode has no turn thread, so this is the only visible sign
  // there that the turn is live again, and it carries the /story write instruction through the
  // optional {?...?} block -- story_id is passed for quick mode only, so the block is stripped for
  // the other modes. turn_end_time is left out for slow mode (a slow turn has no deadline), which
  // strips the optional end-time block.
  try {
    const template = await getConfigValue(connection, 'txtStoryThreadResumed', state.guildId);
    const tokens = { writer_name: activeTurn.discord_display_name };
    if (!isSlowMode) tokens.turn_end_time = newEndTimestamp;
    if (activeTurn.mode === STORY_MODE.QUICK) tokens.story_id = state.guildStoryId;
    await postStoryThreadActivity(connection, interaction.guild, state.storyId, replaceTemplateVariables(template, tokens));
    log(`applyResumeActions: story thread resume line posted for story ${state.storyId} (${state.title}), writer ${activeTurn.discord_display_name}, mode=${state.storyMode}`, { show: false, guildName: interaction?.guild?.name });
  } catch (err) {
    log(`applyResumeActions: story thread resume line failed for story ${state.storyId}: ${err?.stack ?? err}`, { show: true, guildName: interaction?.guild?.name });
  }

  try {
    const linkThreadId = activeTurn.thread_id || getActiveThreadId(activeTurn);
    const threadUrl = `https://discord.com/channels/${state.guildId}/${linkThreadId}`;
    const resumeText = replaceTemplateVariables(await getConfigValue(connection, 'txtTurnResumed', state.guildId), {
      story_title: activeTurn.title,
      turn_end_time: newEndTimestamp ?? '—',
      turn_thread_link: threadUrl,
    });
    await notifyTurnWriter(connection, interaction.guild, interaction.client, state.guildId,
      { discord_user_id: activeTurn.discord_user_id, notification_prefs: activeTurn.notification_prefs, rating: state.rating },
      resumeText);
  } catch (err) {
    log(`Could not notify writer on resume (story ${state.storyId}): ${err}`, { show: true, guildName: interaction?.guild?.name });
  }
}

// Mirrors handleReopenStory's shape below: an immediate, self-contained status transition
// triggered straight from its manage-panel button, not staged behind Save Settings. Decided
// 2026-08-22 — see story/manage.js's STAGED_FIELDS comment for why Pause/Resume moved off the
// staged path (matching Close/Reopen, which were already immediate).
export async function handleTogglePauseResume(connection, interaction, state) {
  const newStatus = state.targetStatus === STORY_STATUS.ACTIVE ? STORY_STATUS.PAUSED : STORY_STATUS.ACTIVE;
  log(`handleTogglePauseResume entry storyId=${state.storyId} ${state.targetStatus}→${newStatus} user=${interaction.user.username}`, { show: true, guildName: interaction?.guild?.name });
  // Already deferred when it runs right after Save (the unsaved-changes prompt's Save and ... button).
  if (!interaction.deferred && !interaction.replied) await interaction.deferUpdate();

  await connection.execute(`UPDATE story SET story_status = ? WHERE story_id = ?`, [newStatus, state.storyId]);

  if (newStatus === STORY_STATUS.PAUSED) {
    await applyPauseActions(connection, interaction, state);
  } else {
    await applyResumeActions(connection, interaction, state);
  }

  updateStoryStatusMessage(connection, interaction.guild, state.storyId).catch(() => {});

  state.targetStatus = newStatus;

  log(`handleTogglePauseResume: story ${state.storyId} status set to ${newStatus}`, { show: true, guildName: interaction?.guild?.name });
}

/**
 * A story reopened with no active writers has nobody to give a turn to, so whoever reopened it is
 * added as a writer and takes the turn (LeeAnn, 2026-12-23). They skip the join form: an old writer
 * row keeps its settings, a new one gets the form's defaults. Works whatever their old status was
 * and with joins closed. Returns their story_writer_id, or null when someone is still active or
 * adding them failed.
 */
export async function addReopenerIfEmpty(connection, interaction, storyId) {
  const [writers] = await connection.execute(
    `SELECT discord_user_id, sw_status, pen_name, turn_privacy, notification_prefs FROM story_writer WHERE story_id = ?`,
    [storyId]
  );
  if (writers.some(w => w.sw_status === WRITER_STATUS.ACTIVE)) return null;

  const { user, guild } = interaction;
  const own = writers.find(w => String(w.discord_user_id) === user.id);
  const joined = await StoryJoin(connection, interaction, {
    penName: own?.pen_name || null,
    writerTurnPrivacy: own?.turn_privacy ?? 0,
    notificationPrefs: own?.notification_prefs ?? 'dm',
    anyStatus: true,
  }, storyId);
  if (!joined.success) {
    log(`addReopenerIfEmpty failed for story ${storyId} user ${user.username} (${user.id}): ${joined.error}`, { show: true, guildName: guild?.name, hub: true });
    return null;
  }
  // A Next Writer pinned before everyone left would take the turn after this one
  await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ?`, [storyId]);
  log(`addReopenerIfEmpty: story ${storyId} had no active writers, ${user.username} (${user.id}) added as writer ${joined.storyWriterId}`, { show: true, guildName: guild?.name });

  const template = await getConfigValue(connection, 'txtStoryThreadWriterJoin', guild.id);
  await postStoryThreadActivity(connection, guild, storyId, replaceTemplateVariables(template, { writer_name: joined.displayName }));
  return joined.storyWriterId;
}

export async function handleReopenStory(connection, interaction, state) {
  log(`handleReopenStory entry storyId=${state.storyId} user=${interaction.user.username}`, { show: true, guildName: interaction?.guild?.name });
  // Already deferred when it runs right after Save (the unsaved-changes prompt's Save and ... button).
  if (!interaction.deferred && !interaction.replied) await interaction.deferUpdate();
  const guildId = state.guildId;

  try {
    await connection.execute(
      `UPDATE story SET story_status = ? WHERE story_id = ?`,
      [STORY_STATUS.ACTIVE, state.storyId]
    );

    try {
      const [storyInfo] = await connection.execute(
        `SELECT story_thread_id, restricted_thread_id, rating FROM story WHERE story_id = ?`, [state.storyId]
      );
      const activeThreadId = storyInfo.length ? getActiveThreadId(storyInfo[0]) : null;
      if (activeThreadId) {
        const storyThread = await interaction.guild.channels.fetch(activeThreadId).catch(() => null);
        if (storyThread) {
          const [txtActive, titleTemplate] = await Promise.all([
            getConfigValue(connection, 'txtActive', guildId),
            getConfigValue(connection, 'txtStoryThreadTitle', guildId)
          ]);
          await wakeThread(storyThread);
          await storyThread.setName(
            titleTemplate.replace('[story_id]', state.guildStoryId).replace('[inputStoryTitle]', state.title).replace('[story_status]', txtActive)
          );
        }
      }
    } catch (err) {
      log(`handleReopenStory: could not update story thread title for story ${state.storyId}: ${err}`, { show: true, guildName: interaction?.guild?.name });
    }

    const addedWriterId = await addReopenerIfEmpty(connection, interaction, state.storyId);
    const nextWriterId = addedWriterId ?? await PickNextWriter(connection, state.storyId);
    if (nextWriterId) {
      const turnResult = await NextTurn(connection, interaction, nextWriterId);
      if (!turnResult.success) {
        log(`handleReopenStory: NextTurn failed for story ${state.storyId} — story has no active turn: ${turnResult.error}`, { show: true, guildName: interaction?.guild?.name, hub: true });
      }
    } else {
      log(`handleReopenStory: no eligible next writer for story ${state.storyId} on reopen — story has no active turn`, { show: true, guildName: interaction?.guild?.name, hub: true });
    }

    updateStoryStatusMessage(connection, interaction.guild, state.storyId).catch(() => {});

    const joinStatus = state.allowJoins
      ? (state.cfg.txtOpen ?? 'open')
      : (state.cfg.txtClosed ?? 'closed');
    const reopenMsg = replaceTemplateVariables(
      await getConfigValue(connection, 'txtReopenSuccess', guildId),
      { story_title: state.title, join_status: joinStatus }
    );

    state.targetStatus = STORY_STATUS.ACTIVE;

    log(`handleReopenStory: story ${state.storyId} reopened successfully`, { show: true, guildName: interaction?.guild?.name });
    return { reopenMsg };
  } catch (err) {
    log(`handleReopenStory failed for story ${state.storyId}: ${err}`, { show: true, guildName: interaction?.guild?.name });
    throw err;
  }
}
