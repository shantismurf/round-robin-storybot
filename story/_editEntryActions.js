/**
 * _editEntryActions.js — what the edit panel does to an entry besides changing its text: delete
 * and restore it, move it (Change Order), credit it to someone else (Change Writer), or post it
 * to the story thread again.
 *
 * story/edit.js checks the person's rights before calling any of these.
 */

import { ActionRowBuilder, LabelBuilder, MessageFlags, ModalBuilder, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { getConfigValue, log, replaceTemplateVariables } from '../utilities.js';
import { getActiveThreadId } from '../storybot.js';
import { ENTRY_STATUS } from '../constants.js';
import { actingAs } from './_editAccess.js';
import { buildDeleteConfirm, buildEditPanel } from './_editPanel.js';
import { replacePanel } from './_editPanelReply.js';
import { postEntryToThread } from './_entryRenderer.js';
import { findNextEntryId, moveEntryToPosition, readEntryPosition, turnNumberSubquery } from './_entryOrder.js';
import {
  listStoryWritersForCredit, logEntryDelete, logEntryReorder, logEntryRestore, logEntryWriterChange, readEntryWriter,
} from './_entryChangeLog.js';

// ---------------------------------------------------------------------------
// Delete and restore
// ---------------------------------------------------------------------------

/** Swap the panel for the delete confirmation. */
export async function showDeleteConfirm(interaction, state) {
  log(`showDeleteConfirm: entry ${state.entryId} (turn ${state.turnNumber}) for ${interaction.user.username}`, { show: false, guildName: interaction?.guild?.name });
  await interaction.editReply(buildDeleteConfirm(state));
}

/**
 * Change an entry's status and record it in its history, in one transaction. The update is
 * conditional on the status it is leaving, so two people clicking at once record one change.
 * Returns false when the entry was no longer in that status.
 */
async function changeEntryStatus(connection, interaction, state, { from, to, record }) {
  const guildName = interaction?.guild?.name;
  const txn = await connection.getConnection();
  try {
    await txn.beginTransaction();
    const [result] = await txn.execute(
      `UPDATE story_entry SET entry_status = ? WHERE story_entry_id = ? AND entry_status = ?`,
      [to, state.entryId, from]
    );
    if (result.affectedRows === 0) {
      await txn.rollback();
      return false;
    }
    await record(txn, {
      entryId: state.entryId,
      editorId: interaction.user.id,
      editorName: interaction.member?.displayName ?? interaction.user.username,
      guildName,
    });
    await txn.commit();
    return true;
  } catch (err) {
    await txn.rollback();
    log(`changeEntryStatus failed for entry ${state.entryId} (${from} to ${to}), story ${state.storyId}, user ${interaction.user.username} (${interaction.user.id}): ${err?.stack ?? err}`, { show: true, guildName });
    throw err;
  } finally {
    txn.release();
  }
}

const logStatusChange = (interaction, state, verb) =>
  log(`Entry ${verb}: entry ${state.entryId} (turn ${state.turnNumber ?? 'none'}, writer ${state.authorName}) in story ${state.storyId} by ${interaction.user.username} (${interaction.user.id}) as ${actingAs(state.access)}`, { show: true, guildName: interaction?.guild?.name });

/** Delete the entry, then show its panel again with Restore Entry on it. */
export async function deleteEntry(connection, interaction, state) {
  const cfg = state.editCfg ?? {};
  const changed = await changeEntryStatus(connection, interaction, state, {
    from: ENTRY_STATUS.CONFIRMED, to: ENTRY_STATUS.DELETED, record: logEntryDelete,
  });
  if (changed) {
    logStatusChange(interaction, state, 'deleted');
    state.hasHistory = true;
    state.access = { ...state.access, deletedBySelf: true };
  }
  state.entryStatus = ENTRY_STATUS.DELETED;
  state.access = { ...state.access, entryStatus: ENTRY_STATUS.DELETED };
  await interaction.editReply(buildEditPanel(state));
  await interaction.followUp({
    content: changed ? cfg.txtManageEntryDeleteSuccess : cfg.txtManageEntryAlreadyDeleted,
    flags: MessageFlags.Ephemeral,
  });
}

/** Bring a deleted entry back to the place in the story it was deleted from. */
export async function restoreEntry(connection, interaction, state) {
  const cfg = state.editCfg ?? {};
  const changed = await changeEntryStatus(connection, interaction, state, {
    from: ENTRY_STATUS.DELETED, to: ENTRY_STATUS.CONFIRMED, record: logEntryRestore,
  });
  await markRestored(connection, state);
  if (changed) logStatusChange(interaction, state, 'restored');
  await interaction.editReply(buildEditPanel(state));
  await interaction.followUp({
    content: changed
      ? replaceTemplateVariables(cfg.txtManageEntryRestoreSuccess, { writer_name: state.authorName })
      : cfg.txtManageEntryAlreadyConfirmed,
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Bring the session up to date once its entry is live again. Its turn number has to be read: a
 * deleted entry has none, and turns may have come and gone since it was deleted.
 */
export async function markRestored(connection, state) {
  state.entryStatus = ENTRY_STATUS.CONFIRMED;
  state.access = { ...state.access, entryStatus: ENTRY_STATUS.CONFIRMED };
  state.hasHistory = true;
  const place = await readEntryPosition(connection, state.entryId);
  state.turnNumber = place ? Number(place.position) : null;
  state.nextEntryId = state.access.isStoryAdmin
    ? await findNextEntryId(connection, state.storyId, state.turnNumber)
    : null;
}

// ---------------------------------------------------------------------------
// Change Order and Change Writer
// ---------------------------------------------------------------------------

/** Open the move modal. Must be the click's first response, so the caller must not defer. */
export async function openChangeOrderModal(connection, interaction, state) {
  const place = await readEntryPosition(connection, state.entryId);
  state.orderTotal = place.totalPositions;
  state.orderPosition = place.position;
  log(`openChangeOrderModal: entry ${state.entryId} is turn ${place.position} of ${place.totalPositions}`, { show: false, guildName: interaction?.guild?.name });
  await interaction.showModal(buildChangeOrderModal(state));
}

// The move modal. The turn number is what the editor sees everywhere else, so that is what the
// field asks for -- entry_order is never shown or typed.
export function buildChangeOrderModal(state) {
  const cfg = state.editCfg ?? {};
  const input = new TextInputBuilder()
    .setCustomId('target_turn')
    .setStyle(TextInputStyle.Short)
    .setMaxLength(6)
    .setPlaceholder(cfg.txtManageEntriesChangeOrderPlaceholder)
    .setValue(String(state.orderPosition ?? state.turnNumber ?? ''));

  return new ModalBuilder()
    .setCustomId('story_edit_order_submit')
    .setTitle(cfg.txtManageEntriesChangeOrderModalTitle)
    .addLabelComponents(
      new LabelBuilder()
        .setLabel(replaceTemplateVariables(cfg.lblManageEntriesChangeOrderTurn, {
          total: String(state.orderTotal ?? 0),
        }))
        .setTextInputComponent(input)
    );
}

/**
 * Apply a typed turn number from the move modal: renumber, log the move, refresh the panel.
 * The whole move is one transaction because the shift and the entry's own new value are only
 * correct together.
 */
export async function applyOrderChange(connection, interaction, state, rawValue) {
  const cfg = state.editCfg ?? {};
  const guildName = interaction?.guild?.name;
  const target = Number.parseInt(String(rawValue).trim(), 10);

  const txn = await connection.getConnection();
  await txn.beginTransaction();
  let result;
  try {
    result = await moveEntryToPosition(txn, state.entryId, target);
    if (!result || result.invalid) {
      await txn.rollback();
      log(`applyOrderChange: rejected "${rawValue}" for entry ${state.entryId} (total ${result?.totalPositions ?? '?'})`, { show: true, guildName });
      return await interaction.followUp({
        content: replaceTemplateVariables(cfg.txtManageEntriesChangeOrderInvalid, {
          total: String(result?.totalPositions ?? state.orderTotal ?? 0),
        }),
        flags: MessageFlags.Ephemeral,
      });
    }
    if (result.unchanged) {
      await txn.rollback();
      log(`applyOrderChange: entry ${state.entryId} is already turn ${result.to}, nothing to move`, { show: true, guildName });
      return await interaction.followUp({
        content: replaceTemplateVariables(cfg.txtManageEntriesChangeOrderNoChange, {
          to_position: String(result.to),
        }),
        flags: MessageFlags.Ephemeral,
      });
    }
    await logEntryReorder(txn, {
      entryId: state.entryId,
      editorId: interaction.user.id,
      editorName: interaction.member?.displayName ?? interaction.user.username,
      from: result.from,
      to: result.to,
      guildName,
    });
    await txn.commit();
  } catch (err) {
    await txn.rollback();
    log(`applyOrderChange failed for entry ${state.entryId}: ${err?.stack ?? err}`, { show: true, guildName });
    throw err;
  } finally {
    txn.release();
  }

  // The panel header carries the turn number, so it has to be refreshed with the new one -- and
  // so does the next entry, since this entry now sits somewhere else in the reading order.
  state.turnNumber = result.to;
  state.hasHistory = true;
  state.nextEntryId = await findNextEntryId(connection, state.storyId, result.to);
  await interaction.editReply(buildEditPanel(state));
  await interaction.followUp({
    content: replaceTemplateVariables(cfg.txtManageEntriesChangeOrderSuccess, {
      to_position: String(result.to),
    }),
    flags: MessageFlags.Ephemeral,
  });
}

// Whether a turn is the story's most recent one. PickNextWriter decides who is up by reading the
// latest turn's writer (story/_turn.js), so changing that turn's writer shifts the rotation,
// while changing an older one is inert. Compared by turn_id for the same reason PickNextWriter
// orders by it rather than by started_at.
async function isLatestTurnOfStory(connection, storyId, turnId) {
  if (!turnId) return false;
  const [rows] = await connection.execute(
    `SELECT t.turn_id
     FROM turn t
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE sw.story_id = ?
     ORDER BY t.turn_id DESC
     LIMIT 1`,
    [storyId]
  );
  return rows.length > 0 && String(rows[0].turn_id) === String(turnId);
}

/** Ask who the entry should be credited to, in a message of its own below the panel. */
export async function showWriterPicker(connection, interaction, state) {
  const writer = await readEntryWriter(connection, state.entryId);
  const writers = await listStoryWritersForCredit(connection, writer?.storyId ?? state.storyId);
  const choices = writers.filter(w => w.id !== writer?.id);
  if (choices.length === 0) {
    // Nobody else to credit it to, so the entry already belongs to the only writer there is.
    return await interaction.followUp({
      content: replaceTemplateVariables(state.editCfg.txtManageEntriesChangeWriterSame, {
        to_writer: writer?.name ?? '',
      }),
      flags: MessageFlags.Ephemeral,
    });
  }
  // Whether this is the story's latest turn decides one line of the prompt: PickNextWriter
  // reads the most recent turn's writer, so changing that one also changes who is up next.
  const isLatest = await isLatestTurnOfStory(connection, writer?.storyId ?? state.storyId, writer?.turnId);
  const select = new StringSelectMenuBuilder()
    .setCustomId('story_edit_writer_select')
    .setPlaceholder(state.editCfg.txtManageEntriesChangeWriterPlaceholder)
    .addOptions(choices.map(w => ({ label: w.name.slice(0, 100), value: w.id })));
  const prompt = replaceTemplateVariables(state.editCfg.txtManageEntriesChangeWriterSelect, {
    turn_number: String(state.turnNumber),
  });
  const latestNote = isLatest ? `\n${state.editCfg.txtManageEntriesChangeWriterLatest}` : '';
  log(`showWriterPicker: entry ${state.entryId}, ${choices.length} candidate writer(s), isLatestTurn=${isLatest}`, { show: false, guildName: interaction?.guild?.name });
  await interaction.followUp({
    content: `${prompt}${latestNote}`,
    components: [new ActionRowBuilder().addComponents(select)],
    flags: MessageFlags.Ephemeral,
  });
}

/**
 * Point this entry's turn at another writer of the same story, and log both sides.
 * One column on turn — every display resolves the name through the join, so nothing else needs
 * updating and there is no denormalised copy to chase.
 */
export async function applyWriterChange(connection, interaction, state, newWriterId) {
  const cfg = state.editCfg ?? {};
  const guildName = interaction?.guild?.name;
  log(`applyWriterChange entry: entry ${state.entryId} -> writer ${newWriterId} by ${interaction.user.username}`, { show: false, guildName });

  const current = await readEntryWriter(connection, state.entryId);
  if (!current) {
    log(`applyWriterChange: entry ${state.entryId} not found`, { show: true, guildName });
    return;
  }

  if (String(current.id) === String(newWriterId)) {
    return await interaction.followUp({
      content: replaceTemplateVariables(cfg.txtManageEntriesChangeWriterSame, { to_writer: current.name }),
      flags: MessageFlags.Ephemeral,
    });
  }

  const writers = await listStoryWritersForCredit(connection, current.storyId);
  const chosen = writers.find(w => String(w.id) === String(newWriterId));
  if (!chosen) {
    log(`applyWriterChange: writer ${newWriterId} is not a writer of story ${current.storyId}`, { show: true, guildName });
    return;
  }

  const txn = await connection.getConnection();
  await txn.beginTransaction();
  try {
    await txn.execute(
      `UPDATE turn SET story_writer_id = ? WHERE turn_id = ?`,
      [newWriterId, current.turnId]
    );
    await logEntryWriterChange(txn, {
      entryId: state.entryId,
      editorId: interaction.user.id,
      editorName: interaction.member?.displayName ?? interaction.user.username,
      previousWriter: current,
      newWriter: chosen,
      guildName,
    });
    await txn.commit();
  } catch (err) {
    await txn.rollback();
    log(`applyWriterChange failed for entry ${state.entryId}: ${err?.stack ?? err}`, { show: true, guildName });
    throw err;
  } finally {
    txn.release();
  }

  state.hasHistory = true;
  state.authorName = chosen.name;
  // The writer select is on its own message, not the panel, so a new panel takes its place.
  await replacePanel(interaction, state, buildEditPanel(state));
  await interaction.followUp({
    content: replaceTemplateVariables(cfg.txtManageEntriesChangeWriterSuccess, {
      turn_number: String(state.turnNumber),
      from_writer: current.name,
      to_writer: chosen.name,
    }),
    flags: MessageFlags.Ephemeral,
  });
}

// ---------------------------------------------------------------------------
// Repost to Story Thread
// ---------------------------------------------------------------------------

/**
 * Repost to Story Thread: posts the entry's current text to the story thread. The panel stays as
 * it is, and the outcome goes in a message below it.
 */
export async function handleRepostEntry(connection, interaction, state) {
  const guildName = interaction?.guild?.name;
  const guildId = state.guildId;
  const entryId = state.entryId;
  const tell = async key => interaction.followUp({ content: await getConfigValue(connection, key, guildId), flags: MessageFlags.Ephemeral });
  log(`handleRepostEntry: entry ${entryId} for ${interaction.user.username} (${interaction.user.id})`, { show: true, guildName });

  try {
    const [rows] = await connection.execute(
      `SELECT se.content, se.created_at, sw.discord_display_name, sw.discord_user_id AS original_author_id,
              s.story_id, s.story_thread_id, s.restricted_thread_id, s.rating, s.show_authors, s.scene_break_divider,
              ${turnNumberSubquery()} AS turn_number,
              (SELECT see.edited_at FROM story_entry_edit see WHERE see.entry_id = se.story_entry_id ORDER BY see.edited_at DESC LIMIT 1) AS last_edited_at,
              (SELECT see.edited_by FROM story_entry_edit see WHERE see.entry_id = se.story_entry_id ORDER BY see.edited_at DESC LIMIT 1) AS last_editor_id
       FROM story_entry se
       JOIN turn t ON se.turn_id = t.turn_id
       JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
       JOIN story s ON sw.story_id = s.story_id
       WHERE se.story_entry_id = ? AND se.entry_status = ?`,
      [ENTRY_STATUS.CONFIRMED, entryId, ENTRY_STATUS.CONFIRMED]
    );

    if (rows.length === 0) {
      return await tell('txtEditEntryNotFound');
    }

    const { content, created_at, discord_display_name, original_author_id, show_authors, scene_break_divider, turn_number, last_edited_at, last_editor_id } = rows[0];
    const activeThreadId = getActiveThreadId(rows[0]);

    if (!activeThreadId) {
      return await tell('txtRepostThreadNotFound');
    }

    const storyThread = await interaction.guild.channels.fetch(activeThreadId).catch(() => null);
    if (!storyThread) {
      return await tell('txtRepostThreadNotFound');
    }

    let showEdited = false;
    if (last_edited_at) {
      const isGrace = String(last_editor_id) === String(original_author_id) &&
                      (new Date(last_edited_at) - new Date(created_at)) <= 60 * 60 * 1000;
      showEdited = !isGrace;
    }

    if (storyThread.locked) await storyThread.setLocked(false);
    if (storyThread.archived) await storyThread.setArchived(false);
    log(`handleRepostEntry: posting entry to thread ${activeThreadId}, content length=${content.length}`, { show: true, guildName });
    await postEntryToThread(connection, storyThread, {
      content, storyId: rows[0].story_id, turnNumber: turn_number, writerName: discord_display_name, showAuthors: !!show_authors,
      edited: showEdited, sceneBreakDivider: scene_break_divider, guildId,
    });
    await tell('txtRepostSuccess');
  } catch (error) {
    log(`handleRepostEntry failed for entry ${entryId}, user ${interaction.user.username} (${interaction.user.id}): ${error?.stack ?? error}`, { show: true, guildName });
    await tell('errProcessingRequest').catch(() => {});
  }
}
