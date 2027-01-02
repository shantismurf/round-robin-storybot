/**
 * _editPanel.js — drawing the edit panel, its delete confirmation and its text box.
 *
 * One panel for everyone, however it was opened. What is on it depends only on the person's
 * rights to the entry (story/_editAccess.js) and on whether the entry is deleted.
 *
 * It is a Components V2 message, because an overflow menu only works in one. That flag can never
 * be taken off a message, so whatever replaces the panel in place (the entry list, the delete
 * confirmation) has to be V2 as well. V2 also caps all the text in a message at 4,000
 * characters, which is why a page is never drawn past EDIT_PAGE_LIMIT.
 */

import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, LabelBuilder, MenuActionItemBuilder,
  MenuActionItemStyle, MessageFlags, ModalBuilder, OverflowMenuBuilder, OverflowMenuGroupBuilder,
  SeparatorBuilder, StringSelectMenuBuilder, TextDisplayBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { chunkEntryContent, configColor, EDIT_PAGE_LIMIT, replaceTemplateVariables } from '../utilities.js';
import { ENTRY_STATUS } from '../constants.js';
import { EDIT_ACTION, isAllowed } from './_editAccess.js';
import { EDIT_FILE_CONFIG_KEYS } from './_editFileRoundTrip.js';

const PANEL_COLOR = 0xffd700;

// Every config key the panel, its confirmation, its text boxes and its messages read, in one list
// so that opening a session is one query.
export const EDIT_PANEL_CONFIG_KEYS = [
  ...EDIT_FILE_CONFIG_KEYS,
  'btnEditPrev', 'btnEditNext', 'btnEditOpen', 'btnEditHistory', 'lblEditEntryContent',
  'btnEditAddPage', 'txtEditModalPageHint', 'btnEditNextEntry', 'btnEditBackToList', 'btnRepostEntry',
  'lblEditEmbedTitle', 'txtManageEntriesDeletedFlag', 'txtEditEmbedFooter', 'lblEditModalTitle',
  'lblPageJumpPlaceholder', 'lblPageJumpOption',
  // Delete and restore
  'btnManageEntriesDelete', 'btnManageEntriesRestore', 'btnCancel',
  'txtTurnDeleteEntryConfirmTitle', 'txtTurnDeleteEntryConfirmNote',
  'txtManageEntryDeleteSuccess', 'txtManageEntryRestoreSuccess',
  'txtManageEntryAlreadyDeleted', 'txtManageEntryAlreadyConfirmed',
  // Change Order and Change Writer
  'btnManageEntriesChangeOrder', 'txtManageEntriesChangeOrderModalTitle',
  'lblManageEntriesChangeOrderTurn', 'txtManageEntriesChangeOrderPlaceholder',
  'txtManageEntriesChangeOrderSuccess', 'txtManageEntriesChangeOrderInvalid',
  'txtManageEntriesChangeOrderNoChange',
  'btnManageEntriesChangeWriter', 'txtManageEntriesChangeWriterSelect',
  'txtManageEntriesChangeWriterPlaceholder', 'txtManageEntriesChangeWriterSuccess',
  'txtManageEntriesChangeWriterSame', 'txtManageEntriesChangeWriterLatest',
  // History
  'txtEditRestoreWarningMulti', 'txtEditRestoreWarningSingle',
  'btnEditHistNewer', 'btnEditHistPrevPage', 'btnEditRestore',
  'btnEditHistNextPage', 'btnEditHistOlder', 'btnEditBackToEntry',
  'txtEditHistoryVersionTitle', 'txtEditHistoryEditedBy',
  'txtEditHistoryChangeTitle', 'txtEditHistoryChangeBy',
  'txtEditHistoryWriterChanged', 'txtEditHistoryMoved',
  'txtEditHistoryDeleted', 'txtEditRestoreSuccess',
];

const text = content => new TextDisplayBuilder().setContent(content);

const button = (customId, label, style = ButtonStyle.Secondary, disabled = false) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style).setDisabled(disabled);

const menuItem = (customId, label, { disabled = false, danger = false } = {}) => {
  const item = new MenuActionItemBuilder().setCustomId(customId).setLabel(label).setDisabled(disabled);
  return danger ? item.setStyle(MenuActionItemStyle.Danger) : item;
};

// Jump-to-page menu, mirroring the read panel's. Discord allows 25 options, so a longer entry
// shows the 25 pages around the current one.
function buildPageJump(state, cfg) {
  const { chunks, chunkPage } = state;
  const maxOptions = 25;
  const rangeEnd = Math.min(chunks.length, Math.max(0, chunkPage - Math.floor(maxOptions / 2)) + maxOptions);
  const rangeStart = Math.max(0, rangeEnd - maxOptions);
  const options = [];
  for (let i = rangeStart; i < rangeEnd; i++) {
    options.push({
      label: replaceTemplateVariables(cfg.lblPageJumpOption, { page: String(i + 1) }).slice(0, 100),
      value: String(i),
      default: i === chunkPage,
    });
  }
  return new StringSelectMenuBuilder()
    .setCustomId('story_edit_jump')
    .setPlaceholder(replaceTemplateVariables(cfg.lblPageJumpPlaceholder, {
      page: String(chunkPage + 1), total: String(chunks.length),
    }))
    .addOptions(options);
}

// The ⋯ menu. Discord allows 8 items across its groups, and this is 7 at its fullest.
function buildOverflowMenu(state, cfg) {
  const { access, hasHistory } = state;
  const isDeleted = state.entryStatus === ENTRY_STATUS.DELETED;

  const everyone = [
    menuItem('story_edit_repost', cfg.btnRepostEntry, { disabled: isDeleted }),
    menuItem('story_edit_export_file', cfg.btnEditExportFile),
    menuItem('story_edit_import_file', cfg.btnEditImportFile, { disabled: isDeleted }),
  ];
  if (hasHistory) everyone.push(menuItem('story_edit_browse_history', cfg.btnEditHistory));

  const menu = new OverflowMenuBuilder().addGroups(new OverflowMenuGroupBuilder().addComponents(...everyone));
  if (access.isStoryAdmin) {
    menu.addGroups(new OverflowMenuGroupBuilder().addComponents(
      menuItem('story_edit_manage_order', cfg.btnManageEntriesChangeOrder, { disabled: isDeleted }),
      menuItem('story_edit_manage_writer', cfg.btnManageEntriesChangeWriter, { disabled: isDeleted }),
    ));
  }
  if (isAllowed(access, EDIT_ACTION.DELETE)) {
    menu.addGroups(new OverflowMenuGroupBuilder().addComponents(
      menuItem('story_edit_manage_delete', cfg.btnManageEntriesDelete, { danger: true }),
    ));
  }
  return menu;
}

/**
 * The edit panel for a live session.
 * @param {object} state a pendingEditData session, with `access` from readEntryAccess
 */
export function buildEditPanel(state) {
  const cfg = state.editCfg ?? {};
  const { chunks, chunkPage, access } = state;
  const chunk = chunks[chunkPage];
  const isMultiPage = chunks.length > 1;
  const isLastPage = chunkPage === chunks.length - 1;
  const isDeleted = state.entryStatus === ENTRY_STATUS.DELETED;

  // A deleted entry has no turn number, so the title shows the deleted flag where it would be.
  // The flag's token is always passed and sits outside a {?...?} block: the flag's own brackets
  // would read as a missing token inside one.
  const title = replaceTemplateVariables(cfg.lblEditEmbedTitle, {
    story_num: String(state.guildStoryId),
    title: state.storyTitle,
    deleted: isDeleted ? cfg.txtManageEntriesDeletedFlag : '',
    ...(isDeleted ? {} : { turn: String(state.turnNumber) }),
    ...(isMultiPage ? { page: String(chunkPage + 1), total: String(chunks.length) } : {}),
  });
  const footer = replaceTemplateVariables(cfg.txtEditEmbedFooter, {
    chars: String(chunk.text.length),
    limit: String(EDIT_PAGE_LIMIT),
    total_chars: String(chunks[chunks.length - 1].end),
  });

  const container = new ContainerBuilder().setAccentColor(PANEL_COLOR);
  container.addTextDisplayComponents(text(`### ${title}`));
  // A page from Add Page is empty until it's saved, and a text display can't be.
  if (chunk.text.trim()) container.addTextDisplayComponents(text(chunk.text));
  container.addTextDisplayComponents(text(`-# ${footer}`));
  container.addSeparatorComponents(new SeparatorBuilder());

  if (isMultiPage) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(buildPageJump(state, cfg)),
      new ActionRowBuilder().addComponents(
        button('story_edit_prev', cfg.btnEditPrev, ButtonStyle.Secondary, chunkPage === 0),
        button('story_edit_next', cfg.btnEditNext, ButtonStyle.Secondary, isLastPage),
      ),
    );
  }

  const main = [button('story_edit_open_modal', cfg.btnEditOpen, ButtonStyle.Primary, isDeleted)];
  // Add Page appends at the end of the entry, so it is only offered on the last page (LeeAnn,
  // 2026-10-22). Anywhere else it would read as "make room here".
  if (isLastPage) main.push(button('story_edit_add_page', cfg.btnEditAddPage, ButtonStyle.Secondary, isDeleted));
  if (isAllowed(access, EDIT_ACTION.RESTORE)) {
    main.push(button('story_edit_manage_restore', cfg.btnManageEntriesRestore, ButtonStyle.Primary));
  }
  main.push(buildOverflowMenu(state, cfg));
  container.addActionRowComponents(new ActionRowBuilder().addComponents(...main));

  const tail = [];
  if (access.isStoryAdmin && state.nextEntryId != null) {
    tail.push(button(`story_edit_next_entry_${state.nextEntryId}`, cfg.btnEditNextEntry, ButtonStyle.Primary));
  }
  if (state.fromList) tail.push(button('story_edit_backlist', cfg.btnEditBackToList));
  if (tail.length > 0) container.addActionRowComponents(new ActionRowBuilder().addComponents(...tail));

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

/**
 * Takes the panel's place until the person confirms or cancels. The entry id is in the button, so
 * a confirmation left open from another entry can't delete this one.
 */
export function buildDeleteConfirm(state) {
  const cfg = state.editCfg ?? {};
  const container = new ContainerBuilder();
  const color = configColor(cfg, 'cfgWarningColor', 'edit panel delete confirm');
  if (color !== null) container.setAccentColor(color);
  const title = replaceTemplateVariables(cfg.txtTurnDeleteEntryConfirmTitle, {
    turn_number: String(state.turnNumber), writer_name: state.authorName,
  });
  container.addTextDisplayComponents(text(`### ${title}`), text(cfg.txtTurnDeleteEntryConfirmNote));
  container.addActionRowComponents(new ActionRowBuilder().addComponents(
    button(`story_edit_delete_confirm_${state.entryId}`, cfg.btnManageEntriesDelete, ButtonStyle.Danger),
    button('story_edit_delete_cancel', cfg.btnCancel),
  ));
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

// The edit modal, shared by the Edit button and Add Page. The entryId and page are in the
// customId so Discord can't cache modal content across entries or pages.
//
// The per-page guidance is a LabelBuilder description, not a TextInputBuilder placeholder: a
// placeholder only renders over an empty field, and setValue() below always pre-fills one.
export function buildEntryModal(state) {
  const cfg = state.editCfg ?? {};
  const isMultiPage = state.chunks.length > 1;
  const pageTokens = isMultiPage
    ? { page: String(state.chunkPage + 1), total: String(state.chunks.length) }
    : {};
  const chunk = state.chunks[state.chunkPage];

  const input = new TextInputBuilder()
    .setCustomId('entry_content')
    .setStyle(TextInputStyle.Paragraph)
    .setMaxLength(4000)
    .setValue(chunk.text.slice(0, 4000));

  return new ModalBuilder()
    .setCustomId(`story_edit_modal_${state.entryId}_p${state.chunkPage}`)
    .setTitle(replaceTemplateVariables(cfg.lblEditModalTitle, pageTokens))
    .addLabelComponents(
      new LabelBuilder()
        .setLabel(cfg.lblEditEntryContent)
        .setDescription(replaceTemplateVariables(cfg.txtEditModalPageHint, {
          page: String(state.chunkPage + 1),
          total: String(state.chunks.length),
          chars: String(chunk.text.length),
          limit: String(EDIT_PAGE_LIMIT),
          // Only on the last page, where the button exists: the hint's optional block drops out
          // without it, so no page points at a button it is not showing.
          ...(state.chunkPage === state.chunks.length - 1 ? { add_label: cfg.btnEditAddPage } : {}),
        }))
        .setTextInputComponent(input)
    );
}

/**
 * The session's pages after one of them is saved. The other pages keep their boundaries and only
 * move by the change in length, because re-chunking the whole entry would shift them under the
 * editor. The saved page itself is split if it grew past the page limit, since the text box
 * accepts 4,000 characters and the panel can't show that many.
 *
 * @param {Array} chunks the pages before the save
 * @param {number} page the page that was saved
 * @param {string} savedText what was stored for it
 * @param {number} start where it was stored in the entry
 */
export function pagesAfterSave(chunks, page, savedText, start) {
  const old = chunks[page];
  const delta = savedText.length - (old.end - old.start);
  const saved = chunkEntryContent(savedText)
    .map(c => ({ text: c.text, start: c.start + start, end: c.end + start }));
  const later = chunks.slice(page + 1)
    .map(c => ({ ...c, start: c.start + delta, end: c.end + delta }));
  return [...chunks.slice(0, page), ...saved, ...later];
}
