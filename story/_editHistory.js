// Edit-history browse/restore flow — dispatched from story/edit.js's handleEditButton for every
// story_edit_history_*/story_edit_hist_chunk_*/story_edit_restore_*/story_edit_back customId,
// after it has deferred the click and checked the person's rights.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags } from 'discord.js';
import { getConfigValue, log, chunkEntryContent, replaceTemplateVariables, configColor } from '../utilities.js';
import { pendingEditData } from './_state.js';
import { ENTRY_STATUS, EDIT_CHANGE_TYPE } from '../constants.js';
import { buildEditPanel } from './_editPanel.js';
import { markRestored } from './_editEntryActions.js';
import { actingAs } from './_editAccess.js';
import { logEntryRestore } from './_entryChangeLog.js';
import { syncReadSession } from './read.js';
import { replacePanel } from './_editPanelReply.js';
import { updateEntryContent } from './_entryContent.js';

// A history row is either a content version or a change (migrations 027 and 033): a reorder, a
// writer change, a deletion or a restore, discriminated by change_type, with NULL meaning
// "content version" because that is what every row held before 027. A change row has no content to page through or restore, so it
// renders its own title, byline and one-line description, and its Restore button is disabled
// rather than hidden -- LeeAnn, 2026-10-22: a move or a writer change is set again with the button
// that set it, and undo exists only for bringing back a deleted entry.
function describeChange(histRow, editCfg) {
  if (histRow.change_type === EDIT_CHANGE_TYPE.DELETE) return editCfg.txtEditHistoryDeleted;
  if (histRow.change_type === EDIT_CHANGE_TYPE.RESTORE) return editCfg.txtEditRestoreSuccess;
  if (histRow.change_type === EDIT_CHANGE_TYPE.REASSIGN) {
    return replaceTemplateVariables(editCfg.txtEditHistoryWriterChanged, {
      from_writer: histRow.previous_writer_name,
      to_writer: histRow.new_writer_name,
    });
  }
  return replaceTemplateVariables(editCfg.txtEditHistoryMoved, {
    from_position: histRow.previous_position,
    to_position: histRow.new_position,
  });
}

async function renderHistoryPage(connection, interaction, state, histPage, histChunkPage = 0) {
  const [rows] = await connection.execute(
    `SELECT edit_id, content, edited_by_name, edited_at,
            change_type, previous_writer_name, new_writer_name, previous_position, new_position
     FROM story_entry_edit
     WHERE entry_id = ? ORDER BY edited_at DESC, edit_id DESC LIMIT 1 OFFSET ?`,
    [state.entryId, histPage]
  );
  const [countRow] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM story_entry_edit WHERE entry_id = ?`,
    [state.entryId]
  );
  const total = countRow[0].cnt;
  // A double click on Older can ask for one row past the end.
  if (rows.length === 0 && histPage > 0) return await renderHistoryPage(connection, interaction, state, histPage - 1);

  const editCfg = state.editCfg ?? {};

  const histRow = rows[0];
  const isChange = histRow.change_type !== null && histRow.change_type !== undefined;
  state.historyPage = histPage;
  state.histChunkPage = isChange ? 0 : histChunkPage;

  // A change row has no content, so there is nothing to chunk and no page to be on.
  const histChunks = isChange ? [] : chunkEntryContent(histRow.content);
  const chunkPage = isChange ? 0 : histChunkPage;
  const version = total - histPage;

  const embed = new EmbedBuilder().setColor(0x99aab5);

  if (isChange) {
    embed
      .setTitle(replaceTemplateVariables(editCfg.txtEditHistoryChangeTitle, { version, total }))
      .setDescription(describeChange(histRow, editCfg))
      .setFooter({ text: replaceTemplateVariables(editCfg.txtEditHistoryChangeBy, {
        edited_by: histRow.edited_by_name, edited_at: histRow.edited_at,
      }) });
  } else {
    const pageTokens = histChunks.length > 1
      ? { page: chunkPage + 1, pages: histChunks.length }
      : {};
    embed
      .setTitle(replaceTemplateVariables(editCfg.txtEditHistoryVersionTitle, { version, total, ...pageTokens }))
      .setDescription(histChunks[chunkPage].text)
      .setFooter({ text: replaceTemplateVariables(editCfg.txtEditHistoryEditedBy, {
        edited_by: histRow.edited_by_name, edited_at: histRow.edited_at,
      }) });

    if (chunkPage === 0) {
      embed.addFields({
        name: '\u200b',
        value: histChunks.length > 1 ? editCfg.txtEditRestoreWarningMulti : editCfg.txtEditRestoreWarningSingle,
      });
    }
  }

  const buttons = [];

  if (histPage > 0) {
    buttons.push(new ButtonBuilder().setCustomId('story_edit_history_prev').setLabel(editCfg.btnEditHistNewer).setStyle(ButtonStyle.Secondary));
  }
  if (!isChange && chunkPage > 0) {
    buttons.push(new ButtonBuilder().setCustomId('story_edit_hist_chunk_prev').setLabel(editCfg.btnEditHistPrevPage).setStyle(ButtonStyle.Secondary));
  }
  if (isChange || chunkPage === 0) {
    buttons.push(new ButtonBuilder()
      .setCustomId(`story_edit_restore_${histRow.edit_id}`)
      .setLabel(editCfg.btnEditRestore)
      .setStyle(ButtonStyle.Primary)
      .setDisabled(isChange));
  }
  if (!isChange && chunkPage < histChunks.length - 1) {
    buttons.push(new ButtonBuilder().setCustomId('story_edit_hist_chunk_next').setLabel(editCfg.btnEditHistNextPage).setStyle(ButtonStyle.Secondary));
  }
  if (histPage < total - 1) {
    buttons.push(new ButtonBuilder().setCustomId('story_edit_history_next').setLabel(editCfg.btnEditHistOlder).setStyle(ButtonStyle.Secondary));
  }
  buttons.push(new ButtonBuilder().setCustomId('story_edit_back').setLabel(editCfg.btnEditBackToEntry).setStyle(ButtonStyle.Secondary));

  const components = [];
  for (let i = 0; i < buttons.length; i += 5) {
    components.push(new ActionRowBuilder().addComponents(...buttons.slice(i, i + 5)));
  }

  return { embeds: [embed], components };
}

async function handleRestoreConfirm(connection, interaction, editId) {
  const state = pendingEditData.get(interaction.user.id);
  if (!state) return;

  // Fetched here rather than read off state.editCfg, so a missing key logs a "Config key not
  // found" error instead of falling back to hard-coded English.
  const editCfg = await getConfigValue(connection, [
    'txtEditRestoreConfirmTitle', 'txtEditRestoreConfirmMulti', 'btnEditRestoreConfirm', 'btnCancel', 'cfgWarningColor',
  ], interaction.guild.id);

  const embed = new EmbedBuilder()
    .setTitle(editCfg.txtEditRestoreConfirmTitle)
    .setDescription(editCfg.txtEditRestoreConfirmMulti);
  const warningColor = configColor(editCfg, 'cfgWarningColor', 'handleRestoreConfirm');
  if (warningColor !== null) embed.setColor(warningColor);

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`story_edit_restore_confirm_${editId}`)
      .setLabel(editCfg.btnEditRestoreConfirm)
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('story_edit_restore_cancel')
      .setLabel(editCfg.btnCancel)
      .setStyle(ButtonStyle.Secondary)
  );

  // The Restore button is on the history message, so this click edits that message directly.
  await interaction.editReply({ embeds: [embed], components: [row] });
}

async function handleRestoreExecute(connection, interaction, editId) {
  const state = pendingEditData.get(interaction.user.id);
  if (!state) return;

  const [histRows] = await connection.execute(
    `SELECT content, change_type FROM story_entry_edit WHERE edit_id = ?`, [editId]
  );
  // A reorder or writer-change row holds no content, so there is nothing to restore. The panel
  // disables Restore on those rows, so reaching here means a stale button from before migration
  // 027's rows existed, or a customId sent by hand -- either way it is treated as nothing to
  // restore rather than writing a NULL over the entry.
  const isRestorable = histRows.length > 0
    && histRows[0].change_type === null
    && histRows[0].content !== null;
  if (!isRestorable) {
    log(`handleRestoreExecute: edit ${editId} is not a content version (change_type=${histRows[0]?.change_type ?? 'missing row'}), nothing to restore`, { show: true, guildName: interaction?.guild?.name });
    return await interaction.editReply({ content: await getConfigValue(connection, 'txtEditHistoryNotFound', interaction.guild.id), embeds: [], components: [] });
  }

  const editorName = interaction.member?.displayName ?? interaction.user.username;
  const wasDeleted = state.entryStatus === ENTRY_STATUS.DELETED;

  // Reverting to a historical version always leaves the entry CONFIRMED (harmless no-op if it
  // already was), even if it happened to be DELETED going in — restoring a deleted entry is a
  // separate, dedicated action (the Restore button, story_edit_manage_restore) that doesn't
  // depend on any history existing; this flow's job is purely "make the content this version's
  // content", and a version restore that silently stayed invisible would be a confusing dead end.
  const txn = await connection.getConnection();
  await txn.beginTransaction();
  try {
    const [current] = await txn.execute(
      `SELECT content FROM story_entry WHERE story_entry_id = ?`, [state.entryId]
    );
    await updateEntryContent(txn, state.entryId, histRows[0].content, {
      editor: { id: interaction.user.id, name: editorName }, previousContent: current[0].content,
      status: ENTRY_STATUS.CONFIRMED, guildName: interaction?.guild?.name,
    });
    if (wasDeleted) {
      await logEntryRestore(txn, {
        entryId: state.entryId, editorId: interaction.user.id, editorName, guildName: interaction?.guild?.name,
      });
    }
    await txn.commit();
  } catch (err) {
    await txn.rollback();
    log(`handleRestoreExecute failed for entry ${state.entryId}, edit ${editId}, user ${interaction.user.username} (${interaction.user.id}): ${err?.stack ?? err}`, { show: true, guildName: interaction?.guild?.name });
    throw err;
  } finally {
    txn.release();
  }

  // The confirm button is on the history message, so a new panel replaces both that message and
  // the old panel (see story/_editPanelReply.js for why the old panel can't be redrawn).
  state.currentContent = histRows[0].content;
  state.chunks = chunkEntryContent(state.currentContent);
  state.chunkPage = 0;
  state.hasHistory = true;
  if (wasDeleted) await markRestored(connection, state);
  log(`handleRestoreExecute: entry ${state.entryId} in story ${state.storyId} reverted to edit ${editId}${wasDeleted ? ' and restored' : ''} by ${interaction.user.username} (${interaction.user.id}) as ${actingAs(state.access)}`, { show: true, guildName: interaction?.guild?.name });

  await replacePanel(interaction, state, buildEditPanel(state));
  await interaction.followUp({ content: state.editCfg.txtEditRestoreSuccess, flags: MessageFlags.Ephemeral });
  await syncReadSession(interaction, state);
}

// Single dispatch entry point — mirrors story/_manageClose.js's pattern (one export, called
// inline from the parent's own customId if/else chain). Returns false for any customId it
// doesn't own, so edit.js's handleEditButton can tell "handled" from "not mine" and fall through
// to its own branches unchanged.
async function handleEditHistoryButton(connection, interaction, state) {
  const customId = interaction.customId;

  if (customId === 'story_edit_browse_history') {
    await interaction.followUp({
      ...(await renderHistoryPage(connection, interaction, state, 0, 0)),
      flags: MessageFlags.Ephemeral
    });

  } else if (customId === 'story_edit_history_prev') {
    await interaction.editReply(
      await renderHistoryPage(connection, interaction, state, Math.max(0, state.historyPage - 1), 0)
    );

  } else if (customId === 'story_edit_history_next') {
    await interaction.editReply(
      await renderHistoryPage(connection, interaction, state, state.historyPage + 1, 0)
    );

  } else if (customId === 'story_edit_hist_chunk_prev') {
    await interaction.editReply(
      await renderHistoryPage(connection, interaction, state, state.historyPage, (state.histChunkPage ?? 0) - 1)
    );

  } else if (customId === 'story_edit_hist_chunk_next') {
    await interaction.editReply(
      await renderHistoryPage(connection, interaction, state, state.historyPage, (state.histChunkPage ?? 0) + 1)
    );

  } else if (customId === 'story_edit_restore_cancel') {
    await interaction.editReply(
      await renderHistoryPage(connection, interaction, state, state.historyPage, state.histChunkPage ?? 0)
    );

  } else if (customId.startsWith('story_edit_restore_confirm_')) {
    const editId = parseInt(customId.split('_').at(-1));
    await handleRestoreExecute(connection, interaction, editId);

  } else if (customId.startsWith('story_edit_restore_')) {
    const editId = parseInt(customId.split('_').at(-1));
    await handleRestoreConfirm(connection, interaction, editId);

  } else if (customId === 'story_edit_back') {
    // Close the history message and return focus to the panel. The Back button is on the
    // history message, so this click's own deleteReply() targets it, with a fresh token.
    await interaction.deleteReply().catch(() => {});

  } else {
    return false;
  }
  return true;
}

export { handleEditHistoryButton, renderHistoryPage, handleRestoreConfirm, handleRestoreExecute };
