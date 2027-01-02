/**
 * edit.js — opening an entry in the edit panel, answering the panel's clicks, and saving edits.
 *
 * Every way in (`/story edit`, the entry lists, Edit in `/story read`, Next Entry) goes through
 * openEditSession, and every click and save goes through checkRights first. The rest lives in:
 *   _editAccess.js        who may do what
 *   _editPanel.js         drawing the panel, the delete confirmation and the text box
 *   _editEntryActions.js  delete, restore, Change Order, Change Writer, repost
 *   _editHistory.js       History
 *   _editFileRoundTrip.js Export for Editing and Import Edited Entry
 *   _manageEntries.js     the entry lists
 */

import { MessageFlags } from 'discord.js';
import { getConfigValue, log, sanitizeModalInput, resolveStoryId, chunkEntryContent, restoreChunkEdges } from '../utilities.js';
import { resolveMentionsToPlainText } from './_entryMarkup.js';
import { pendingEditData } from './_state.js';
import { syncReadSession } from './read.js';
import { buildEntryListMessage } from './_manageEntriesList.js';
import { handleEditHistoryButton } from './_editHistory.js';
import { ENTRY_STATUS } from '../constants.js';
import { turnNumberSubquery, findNextEntryId } from './_entryOrder.js';
import { buildImportModal, handleExportFile, handleImportModalSubmit, handleImportConfirm } from './_editFileRoundTrip.js';
import { updateEntryContent } from './_entryContent.js';
import { EDIT_ACTION, isAllowed, logRefusal, readEntryAccess, refusalFor } from './_editAccess.js';
import { buildEditPanel, buildEntryModal, EDIT_PANEL_CONFIG_KEYS, pagesAfterSave } from './_editPanel.js';
import {
  applyOrderChange, applyWriterChange, deleteEntry, handleRepostEntry, openChangeOrderModal, restoreEntry,
  showDeleteConfirm, showWriterPicker,
} from './_editEntryActions.js';

// ---------------------------------------------------------------------------
// Opening
// ---------------------------------------------------------------------------

async function handleEdit(connection, interaction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guildId = interaction.guild.id;
  const storyId = await resolveStoryId(connection, guildId, interaction.options.getString('story_id'));
  if (!storyId) {
    return await interaction.editReply({ content: await getConfigValue(connection, 'txtStoryNotFound', guildId) });
  }

  const turnNumber = interaction.options.getInteger('turn');
  if (turnNumber == null) {
    log(`handleEdit: no turn given, opening the entry list for story ${storyId}`, { show: false, guildName: interaction?.guild?.name });
    return await interaction.editReply(await buildEntryListMessage(connection, interaction, { guildId, storyId }));
  }
  await openEditSession(connection, interaction, { guildId, storyId, turnNumber, source: 'command' });
}

/**
 * Open an entry in the edit panel. The interaction must already be deferred.
 *
 * @param {object} target
 * @param {number} [target.turnNumber] find the entry by its turn number in /story read, or
 * @param {number|string} [target.entryId] by its id
 * @param {'command'|'list'|'read'|'next'} target.source where it was opened from. From /story
 *   read the panel goes in a message of its own. Everywhere else it replaces what was clicked.
 * @param {boolean} [target.fromList] show Back to List
 * @param {object} [target.read] { session, interaction } of the /story read page behind the
 *   panel, so a save can update it
 */
async function openEditSession(connection, interaction, { guildId, storyId, turnNumber = null, entryId = null, source, fromList = false, read = null }) {
  const guildName = interaction?.guild?.name;
  const user = `${interaction.user.username} (${interaction.user.id})`;
  // A refusal must not replace the message that was clicked: the lists and the panel are V2
  // messages, which can't take plain text, and the person still needs them.
  const refuse = async key => {
    const content = await getConfigValue(connection, key, guildId);
    if (source === 'command') return await interaction.editReply({ content });
    return await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
  };

  // By turn number only live entries count, the same as /story read. By id a deleted entry is
  // found too, and the rights check below decides who may open it.
  const byTurn = entryId == null;
  const [rows] = await connection.execute(
    `SELECT se.story_entry_id, se.content, se.entry_status, sw.story_id,
            sw.discord_display_name AS author_name, s.guild_story_id, s.title,
            ${turnNumberSubquery()} AS turn_number,
            EXISTS (SELECT 1 FROM story_entry_edit see WHERE see.entry_id = se.story_entry_id) AS has_history
     FROM story_entry se
     JOIN turn t ON se.turn_id = t.turn_id
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     JOIN story s ON sw.story_id = s.story_id
     WHERE sw.story_id = ? AND ${byTurn
       ? `se.entry_status = ? AND ${turnNumberSubquery()} = ?`
       : 'se.story_entry_id = ? AND se.entry_status IN (?, ?)'}`,
    byTurn
      ? [ENTRY_STATUS.CONFIRMED, storyId, ENTRY_STATUS.CONFIRMED, ENTRY_STATUS.CONFIRMED, turnNumber]
      : [ENTRY_STATUS.CONFIRMED, storyId, entryId, ENTRY_STATUS.CONFIRMED, ENTRY_STATUS.DELETED]
  );
  if (rows.length === 0) {
    log(`openEditSession: ${byTurn ? `turn ${turnNumber}` : `entry ${entryId}`} not found in story ${storyId}, asked for by ${user}`, { show: true, guildName });
    return await refuse('txtEditEntryNotFound');
  }
  const entry = rows[0];
  const isDeleted = entry.entry_status === ENTRY_STATUS.DELETED;

  const access = await readEntryAccess(connection, interaction, guildId, entry.story_entry_id);
  // A deleted entry is only ever opened to restore it.
  const action = isDeleted ? EDIT_ACTION.RESTORE : EDIT_ACTION.VIEW;
  const reason = refusalFor(access, action);
  if (reason) {
    logRefusal(interaction, { storyId, entryId: entry.story_entry_id, action: 'open', reason });
    return await refuse(reason);
  }

  const resolvedTurn = isDeleted ? null : Number(entry.turn_number);
  const state = {
    entryId: entry.story_entry_id,
    entryStatus: entry.entry_status,
    access,
    storyId,
    guildId,
    authorName: entry.author_name,
    currentContent: entry.content,
    chunks: chunkEntryContent(entry.content),
    chunkPage: 0,
    hasHistory: Number(entry.has_history) > 0,
    historyPage: 0,
    turnNumber: resolvedTurn,
    storyTitle: entry.title.length > 50 ? entry.title.slice(0, 50) + '…' : entry.title,
    guildStoryId: entry.guild_story_id,
    originalInteraction: interaction,
    fromList,
    read,
    editCfg: await getConfigValue(connection, EDIT_PANEL_CONFIG_KEYS, guildId),
    nextEntryId: !isDeleted && isAllowed(access, EDIT_ACTION.NEXT_ENTRY)
      ? await findNextEntryId(connection, storyId, resolvedTurn)
      : null,
  };
  pendingEditData.set(interaction.user.id, state);

  log(`openEditSession: opened entry ${state.entryId} (turn ${resolvedTurn ?? 'none'}, ${entry.entry_status}) in story ${storyId} for ${user} from ${source}, storyAdmin=${access.isStoryAdmin} author=${access.isAuthor} currentWriter=${access.isCurrentWriter}`, { show: false, guildName });

  const panel = buildEditPanel(state);
  if (source === 'read') {
    const message = await interaction.followUp({ ...panel, flags: panel.flags | MessageFlags.Ephemeral });
    state.panelMessageId = message.id;
    return;
  }
  await interaction.editReply(panel);
}

// ---------------------------------------------------------------------------
// Rights
// ---------------------------------------------------------------------------

/**
 * Read this person's rights to the open entry again and say whether they may do this, telling
 * them why if not. Also picks up an entry that someone else deleted or restored meanwhile.
 */
async function checkRights(connection, interaction, state, action) {
  const access = await readEntryAccess(connection, interaction, state.guildId, state.entryId);
  const reason = refusalFor(access, action);
  if (access) {
    state.access = access;
    state.entryStatus = access.entryStatus;
  }
  if (!reason) return true;

  logRefusal(interaction, { storyId: state.storyId, entryId: state.entryId, action, reason });
  const message = { content: await getConfigValue(connection, reason, state.guildId), flags: MessageFlags.Ephemeral };
  if (interaction.deferred || interaction.replied) await interaction.followUp(message);
  else await interaction.reply(message);
  return false;
}

// What each click does, for the rights check. These open a box, so nothing may be sent to
// Discord before it.
const MODAL_CLICKS = {
  story_edit_open_modal: EDIT_ACTION.EDIT,
  story_edit_add_page: EDIT_ACTION.EDIT,
  story_edit_import_file: EDIT_ACTION.IMPORT,
  story_edit_manage_order: EDIT_ACTION.CHANGE_ORDER,
};
// Everything else is deferred first.
const CLICKS = {
  story_edit_prev: EDIT_ACTION.VIEW,
  story_edit_next: EDIT_ACTION.VIEW,
  story_edit_jump: EDIT_ACTION.VIEW,
  story_edit_delete_cancel: EDIT_ACTION.VIEW,
  story_edit_repost: EDIT_ACTION.REPOST,
  story_edit_export_file: EDIT_ACTION.EXPORT,
  story_edit_import_confirm: EDIT_ACTION.IMPORT,
  story_edit_manage_delete: EDIT_ACTION.DELETE,
  story_edit_manage_restore: EDIT_ACTION.RESTORE,
  story_edit_manage_writer: EDIT_ACTION.CHANGE_WRITER,
  story_edit_writer_select: EDIT_ACTION.CHANGE_WRITER,
};

/** The EDIT_ACTION a click needs, or null for the two that only close or leave the panel. */
export function actionForClick(customId) {
  if (customId === 'story_edit_backlist' || customId === 'story_edit_back') return null;
  const exact = MODAL_CLICKS[customId] ?? CLICKS[customId];
  if (exact) return exact;
  if (customId.startsWith('story_edit_delete_confirm_')) return EDIT_ACTION.DELETE;
  if (customId.startsWith('story_edit_next_entry_')) return EDIT_ACTION.NEXT_ENTRY;
  if (/^story_edit_restore_(confirm_)?\d+$/.test(customId)) return EDIT_ACTION.RESTORE_VERSION;
  return EDIT_ACTION.HISTORY;
}

async function replySessionExpired(connection, interaction) {
  const message = { content: await getConfigValue(connection, 'txtEditSessionExpired', interaction.guild.id), flags: MessageFlags.Ephemeral };
  if (interaction.deferred || interaction.replied) await interaction.followUp(message);
  else await interaction.reply(message);
}

// ---------------------------------------------------------------------------
// Clicks
// ---------------------------------------------------------------------------

/** Every button, select and ⋯ menu item on the panel and on the messages it opens. */
async function handleEditButton(connection, interaction) {
  const userId = interaction.user.id;
  const customId = interaction.customId;
  const guildName = interaction?.guild?.name;
  const state = pendingEditData.get(userId);
  log(`handleEditButton: ${interaction.user.username} (${userId}) clicked ${customId} on entry ${state?.entryId ?? 'none (no session)'}`, { show: false, guildName });

  if (!state) {
    await interaction.deferUpdate();
    return;
  }

  const opensModal = customId in MODAL_CLICKS;
  if (!opensModal) await interaction.deferUpdate();

  const action = actionForClick(customId);
  if (action && !(await checkRights(connection, interaction, state, action))) return;

  // Every branch below redraws through `interaction`, never state.originalInteraction: the
  // click's token is fresh, while the one that opened the panel dies after 15 minutes. See
  // story/_editPanelReply.js.
  if (customId === 'story_edit_prev') {
    state.chunkPage = Math.max(0, state.chunkPage - 1);
    await interaction.editReply(buildEditPanel(state));

  } else if (customId === 'story_edit_next') {
    state.chunkPage = Math.min(state.chunks.length - 1, state.chunkPage + 1);
    await interaction.editReply(buildEditPanel(state));

  } else if (customId === 'story_edit_jump') {
    const selected = parseInt(interaction.values[0], 10);
    if (!isNaN(selected)) {
      state.chunkPage = Math.min(state.chunks.length - 1, Math.max(0, selected));
    }
    await interaction.editReply(buildEditPanel(state));

  } else if (customId === 'story_edit_open_modal') {
    await interaction.showModal(buildEntryModal(state));

  } else if (customId === 'story_edit_add_page') {
    // Appends an empty page at the end of the entry and opens it, so growing an entry no longer
    // means saving and reopening to force a re-chunk. start === end === content length makes the
    // splice in handleEditModalSubmit a pure append. isNew marks it so an empty submit can drop
    // the page instead of erroring, and so the save knows to add the paragraph break.
    //
    // The panel behind the box still shows the previous page. If the writer cancels, the empty
    // page stays in state but contributes nothing to any later save (it spans no characters), and
    // the next openEditSession re-chunks from content and drops it.
    const contentLength = state.currentContent.length;
    state.chunks.push({ text: '', start: contentLength, end: contentLength, isNew: true });
    state.chunkPage = state.chunks.length - 1;
    log(`story_edit_add_page: entry ${state.entryId} now has ${state.chunks.length} page(s) in session (user ${interaction.user.username})`, { show: false, guildName });
    await interaction.showModal(buildEntryModal(state));

  } else if (customId === 'story_edit_manage_delete') {
    await showDeleteConfirm(interaction, state);

  } else if (customId === 'story_edit_delete_cancel') {
    log(`story_edit_delete_cancel: entry ${state.entryId} kept by ${interaction.user.username}`, { show: false, guildName });
    await interaction.editReply(buildEditPanel(state));

  } else if (customId.startsWith('story_edit_delete_confirm_')) {
    // A confirmation left open from another entry no longer matches the session.
    if (customId !== `story_edit_delete_confirm_${state.entryId}`) {
      log(`${customId} doesn't match the open entry ${state.entryId}, nothing deleted (user ${interaction.user.username})`, { show: true, guildName });
      return await replySessionExpired(connection, interaction);
    }
    await deleteEntry(connection, interaction, state);

  } else if (customId === 'story_edit_manage_restore') {
    await restoreEntry(connection, interaction, state);

  } else if (customId === 'story_edit_manage_order') {
    await openChangeOrderModal(connection, interaction, state);

  } else if (customId === 'story_edit_manage_writer') {
    await showWriterPicker(connection, interaction, state);

  } else if (customId === 'story_edit_writer_select') {
    await applyWriterChange(connection, interaction, state, interaction.values[0]);

  } else if (customId === 'story_edit_repost') {
    await handleRepostEntry(connection, interaction, state);

  } else if (customId === 'story_edit_export_file') {
    await handleExportFile(connection, interaction, state);

  } else if (customId === 'story_edit_import_file') {
    await interaction.showModal(buildImportModal(state.editCfg));

  } else if (customId === 'story_edit_import_confirm') {
    const applied = await handleImportConfirm(connection, interaction, state, buildEditPanel);
    if (applied) await syncReadSession(interaction, state);

  } else if (customId === 'story_edit_backlist') {
    log(`story_edit_backlist: back to the entry list for story ${state.storyId} (user ${interaction.user.username})`, { show: false, guildName });
    pendingEditData.delete(userId);
    await interaction.editReply(await buildEntryListMessage(connection, interaction, { guildId: state.guildId, storyId: state.storyId }));

  } else if (customId.startsWith('story_edit_next_entry_')) {
    await openEditSession(connection, interaction, {
      guildId: state.guildId, storyId: state.storyId, entryId: parseInt(customId.split('_').at(-1), 10),
      source: 'next', fromList: state.fromList, read: state.read,
    });

  } else {
    await handleEditHistoryButton(connection, interaction, state);
  }
}

// ---------------------------------------------------------------------------
// Boxes
// ---------------------------------------------------------------------------

/** The Change Order box's submit, routed from commands/story.js. */
export async function handleChangeOrderModalSubmit(connection, interaction) {
  await interaction.deferUpdate();
  const state = pendingEditData.get(interaction.user.id);
  if (!state) {
    log(`handleChangeOrderModalSubmit: no session for ${interaction.user.username}`, { show: true, guildName: interaction?.guild?.name });
    return;
  }
  if (!(await checkRights(connection, interaction, state, EDIT_ACTION.CHANGE_ORDER))) return;
  await applyOrderChange(connection, interaction, state, interaction.fields.getTextInputValue('target_turn'));
}

/** The Import Edited Entry box's submit, routed from commands/story.js. */
export async function handleImportFileModalSubmit(connection, interaction) {
  await interaction.deferUpdate();
  const state = pendingEditData.get(interaction.user.id);
  if (!state) {
    log(`handleImportFileModalSubmit: no session for ${interaction.user.username}`, { show: true, guildName: interaction?.guild?.name });
    return;
  }
  if (!(await checkRights(connection, interaction, state, EDIT_ACTION.IMPORT))) return;
  await handleImportModalSubmit(connection, interaction, state);
}

// The paragraph break needed in front of text appended to the end of an entry, so the appended
// page starts a new paragraph without stacking blank lines on whatever the entry already ends with.
function leadingBreakFor(content) {
  if (!content) return '';
  if (content.endsWith('\n\n')) return '';
  if (content.endsWith('\n')) return '\n';
  return '\n\n';
}

async function handleEditModalSubmit(connection, interaction) {
  const userId = interaction.user.id;
  const state = pendingEditData.get(userId);
  // The box names the entry it was opened for. If another entry has been opened since, saving
  // this text would put it over the wrong one.
  if (!state || !interaction.customId.startsWith(`story_edit_modal_${state.entryId}_p`)) {
    log(`handleEditModalSubmit: ${interaction.customId} from ${interaction.user.username} doesn't match the open entry ${state?.entryId ?? 'none'}, nothing saved`, { show: true, guildName: interaction?.guild?.name });
    return await interaction.reply({
      content: await getConfigValue(connection, 'txtEditSessionExpired', interaction.guild?.id ?? state?.guildId),
      flags: MessageFlags.Ephemeral
    });
  }

  const editedChunk = sanitizeModalInput(
    interaction.fields.getTextInputValue('entry_content'),
    4000, true
  );
  if (!editedChunk) {
    // A page added by Add Page that comes back empty means "never mind", not an error — drop the
    // page and refresh the panel. Emptying a page that holds real text is still rejected, since
    // that would silently delete part of the entry.
    const pendingPage = state.chunks[state.chunkPage];
    if (pendingPage?.isNew) {
      state.chunks.splice(state.chunkPage, 1);
      state.chunkPage = Math.max(0, state.chunks.length - 1);
      log(`handleEditModalSubmit: discarded unsaved added page on entry ${state.entryId} (user ${interaction.user.username})`, { show: false, guildName: interaction?.guild?.name });
      await interaction.deferUpdate();
      return await interaction.editReply(buildEditPanel(state));
    }
    return await interaction.reply({ content: await getConfigValue(connection, 'txtEditEntryEmpty', state.guildId), flags: MessageFlags.Ephemeral });
  }

  // This box was opened from the panel, so deferUpdate + editReply on `interaction` redraws the
  // panel in place.
  await interaction.deferUpdate();
  if (!(await checkRights(connection, interaction, state, EDIT_ACTION.EDIT))) return;

  const [entryRows] = await connection.execute(
    `SELECT content FROM story_entry WHERE story_entry_id = ?`, [state.entryId]
  );
  if (entryRows.length === 0) {
    await interaction.followUp({ content: await getConfigValue(connection, 'txtEditEntryNotFound', state.guildId), flags: MessageFlags.Ephemeral });
    return;
  }

  const currentContent = entryRows[0].content;
  const chunk = state.chunks[state.chunkPage];

  // Resolve mentions to plain display text in the new text only — see
  // docs/plans/PLAN-mention-display-text.md. An edit is a new submission of this chunk, so it
  // goes through the same resolution as any other write. The untouched surrounding
  // currentContent is left alone rather than re-resolved: it's either already plain text from a
  // prior write, or (for entries written before this feature existed) still holds raw tokens
  // that resolveMentionsToPlainText would happily flatten too, but touching text outside what
  // the writer actually edited isn't this action's job.
  const resolvedChunk = await resolveMentionsToPlainText(
    editedChunk, interaction.guild,
    await getConfigValue(connection, [
      'txtExportPlaceholderUser', 'txtExportPlaceholderChannel', 'txtExportPlaceholderRole'
    ], state.guildId)
  );
  // A page added by Add Page has no existing text and no seam of its own, so it carries the
  // paragraph break that would normally separate it from the page before. It also appends at the
  // freshly-read content length rather than the offset captured when the button was pressed, so
  // an edit landing in between can't make it splice at a stale position.
  const savedChunk = chunk.isNew
    ? leadingBreakFor(currentContent) + resolvedChunk.trim()
    // Put back the seam whitespace the modal trimmed, or the page's closing paragraph break is lost.
    : restoreChunkEdges(chunk.text, resolvedChunk);
  log(`handleEditModalSubmit: entry ${state.entryId} page ${state.chunkPage}${chunk.isNew ? ' (added)' : ''} saved ${savedChunk.length} chars (modal returned ${editedChunk.length}, after mentions ${resolvedChunk.length})`, { show: false, guildName: interaction?.guild?.name });
  const newContent = chunk.isNew
    ? currentContent + savedChunk
    : currentContent.slice(0, chunk.start) + savedChunk + currentContent.slice(chunk.end);

  const editorName = interaction.member?.displayName ?? interaction.user.username;

  const txn = await connection.getConnection();
  await txn.beginTransaction();
  try {
    await updateEntryContent(txn, state.entryId, newContent, {
      editor: { id: userId, name: editorName }, previousContent: currentContent, guildName: interaction?.guild?.name,
    });
    await txn.commit();
  } catch (err) {
    await txn.rollback();
    log(`handleEditModalSubmit failed for entry ${state.entryId}, user ${interaction.user.username} (${userId}): ${err?.stack ?? err}`, { show: true, guildName: interaction?.guild?.name });
    throw err;
  } finally {
    txn.release();
  }

  // Measured from what was actually stored (seam whitespace restored, mentions resolved), not the
  // raw value from the box, or the later pages' boundaries drift. A page from Add Page lands at the
  // end of the entry as it was read just now, and stops being new: otherwise editing it again
  // would append a second copy.
  state.chunks = pagesAfterSave(state.chunks, state.chunkPage, savedChunk, chunk.isNew ? currentContent.length : chunk.start);
  state.currentContent = newContent;
  state.hasHistory = true;

  await interaction.editReply(buildEditPanel(state));
  await syncReadSession(interaction, state);
}

export { handleEdit, openEditSession, handleEditButton, handleEditModalSubmit };
