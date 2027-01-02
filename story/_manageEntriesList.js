// The entry lists, drawn: pick an entry to edit, page through the rest, enter a turn number, or
// open the deleted ones. `/story edit` without a turn number and Manage Entries in `/story manage`
// open the same list, and what is on it depends on the person's rights:
//   story admin     every writer's entries, and every deleted entry
//   current writer  their own entries, and the ones they deleted themselves
//
// The live list holds only live entries, so its turn numbers always match `/story read`. Deleted
// entries have no turn number and get a list of their own (LeeAnn, 2027-01-02).
//
// The clicks are in story/_manageEntries.js. Everything here is Components V2, because the edit
// panel replaces the list in place and that flag can't be changed on a message afterwards.

import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, LabelBuilder, MessageFlags, ModalBuilder,
  StringSelectMenuBuilder, TextDisplayBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import { buildImportStoryButton } from './_importStory.js';
import { finalMessage } from './_metadataModals.js';
import { getConfigValue, log, replaceTemplateVariables } from '../utilities.js';
import { EDIT_CHANGE_TYPE, ENTRY_STATUS } from '../constants.js';
import { turnNumberSubquery, entryOrderSort } from './_entryOrder.js';
import { readStoryStanding } from './_editAccess.js';
import { deletedBySubquery } from './_entryChangeLog.js';

export const ENTRY_PAGE_SIZE = 25;

/** Which list: the entries in the story, or the deleted ones. Goes in the customIds. */
export const LIST_VIEW = Object.freeze({ LIVE: 'live', DELETED: 'deleted' });

const LIST_CONFIG_KEYS = [
  'lblManageEntriesEntryOption', 'lblEditMyEntryOption',
  'txtManageEntriesSelectEntry', 'txtEditMyEntriesSelect', 'txtEditDeletedEntriesSelect',
  'txtManageEntriesNoEntries', 'txtEditMyEntriesNone', 'txtEditNotCurrentWriter',
  'txtManageEntriesEntryPlaceholder', 'txtManageEntriesMoreEntries',
  'btnEditEnterTurn', 'btnEditDeletedEntries', 'btnEditBackToList',
  // The whole-story upload lives on the story admin's list: it acts on every entry at once, so it
  // does not belong on a panel scoped to one of them.
  'btnManageEntriesImport',
];

// The entries a person may see in a view. `writerUserId` null means everyone's.
function listFilter(storyId, view, writerUserId) {
  const isDeleted = view === LIST_VIEW.DELETED;
  let where = 'sw.story_id = ? AND se.entry_status = ?';
  const params = [storyId, isDeleted ? ENTRY_STATUS.DELETED : ENTRY_STATUS.CONFIRMED];
  if (writerUserId) {
    where += ' AND sw.discord_user_id = ?';
    params.push(writerUserId);
    if (isDeleted) {
      where += ` AND ${deletedBySubquery()} = ?`;
      params.push(EDIT_CHANGE_TYPE.DELETE, writerUserId);
    }
  }
  return { where, params };
}

/**
 * One page of a story's entries in reading order, plus one extra row when there are more.
 *
 * @param {object} [opts]
 * @param {'live'|'deleted'} [opts.view]
 * @param {string|null} [opts.writerUserId] only this writer's entries, and in the deleted view
 *   only those they deleted themselves. Omit for a story admin.
 */
export async function fetchStoryEntries(connection, storyId, offset, limit, { view = LIST_VIEW.LIVE, writerUserId = null } = {}) {
  const { where, params } = listFilter(storyId, view, writerUserId);
  const [rows] = await connection.execute(
    `SELECT
       se.story_entry_id,
       LEFT(se.content, 50) AS preview,
       COALESCE(se.word_count, 0) AS word_count,
       sw.discord_display_name AS writer_name,
       ${turnNumberSubquery()} AS turn_number
     FROM story_entry se
     JOIN turn t ON se.turn_id = t.turn_id
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE ${where}
     ORDER BY ${entryOrderSort()} ASC LIMIT ? OFFSET ?`,
    [ENTRY_STATUS.CONFIRMED, ...params, limit + 1, offset]
  );
  return rows;
}

async function countDeletedEntries(connection, storyId, writerUserId) {
  const { where, params } = listFilter(storyId, LIST_VIEW.DELETED, writerUserId);
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt
     FROM story_entry se
     JOIN turn t ON se.turn_id = t.turn_id
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE ${where}`,
    params
  );
  return Number(rows[0]?.cnt ?? 0);
}

const button = (customId, label) =>
  new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(ButtonStyle.Secondary);

/**
 * Draw one page of a list.
 *
 * @param {object} cfg LIST_CONFIG_KEYS values
 * @param {object} list
 * @param {Array} list.entries from fetchStoryEntries, including its extra row
 * @param {number} list.offset
 * @param {'live'|'deleted'} list.view
 * @param {boolean} list.isStoryAdmin
 * @param {boolean} list.hasDeleted whether to offer Deleted Entries
 * @param {number|string} list.storyId travels in the customIds, so the list needs no session
 */
export function renderEntryList(cfg, { entries, offset, view, isStoryAdmin, hasDeleted, storyId }) {
  const isDeletedView = view === LIST_VIEW.DELETED;
  const container = new ContainerBuilder();

  let heading = isStoryAdmin ? cfg.txtManageEntriesSelectEntry : cfg.txtEditMyEntriesSelect;
  if (isDeletedView) heading = cfg.txtEditDeletedEntriesSelect;
  if (entries.length === 0) heading = isStoryAdmin ? cfg.txtManageEntriesNoEntries : cfg.txtEditMyEntriesNone;
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(heading));

  if (entries.length > 0) {
    const hasMore = entries.length > ENTRY_PAGE_SIZE;
    // Discord caps a select menu at 25 options, so the "more" option takes one entry's place.
    const shown = entries.slice(0, hasMore ? ENTRY_PAGE_SIZE - 1 : ENTRY_PAGE_SIZE);
    const labelTemplate = isStoryAdmin ? cfg.lblManageEntriesEntryOption : cfg.lblEditMyEntryOption;
    const options = shown.map(e => ({
      label: replaceTemplateVariables(labelTemplate, {
        // Left out for a deleted entry, which drops the label's optional turn number.
        ...(isDeletedView ? {} : { turn_number: String(e.turn_number) }),
        writer_name: e.writer_name ?? '',
        word_count: String(e.word_count),
        preview: (e.preview ?? '').replace(/\n/g, ' '),
      }).slice(0, 100),
      value: String(e.story_entry_id),
    }));
    if (hasMore) {
      const next = offset + shown.length;
      options.push({
        label: replaceTemplateVariables(cfg.txtManageEntriesMoreEntries, { offset: String(next + 1) }),
        value: `__entrypage__${next}`,
      });
    }
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`story_edit_list_select_${view}_${storyId}`)
        .setPlaceholder(cfg.txtManageEntriesEntryPlaceholder)
        .addOptions(options)
    ));
  }

  const buttons = [];
  if (isDeletedView) {
    buttons.push(button(`story_edit_list_open_${LIST_VIEW.LIVE}_${storyId}`, cfg.btnEditBackToList));
  } else {
    if (entries.length > 0) buttons.push(button(`story_edit_list_turn_${storyId}`, cfg.btnEditEnterTurn));
    if (hasDeleted) buttons.push(button(`story_edit_list_open_${LIST_VIEW.DELETED}_${storyId}`, cfg.btnEditDeletedEntries));
    // Story admins only: the whole-story upload rewrites order, credits and existence across
    // every entry.
    if (isStoryAdmin && entries.length > 0) buttons.push(buildImportStoryButton(cfg, storyId));
  }
  if (buttons.length > 0) container.addActionRowComponents(new ActionRowBuilder().addComponents(...buttons));

  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

/**
 * The list this person gets, fetched and drawn: the one call behind every way of opening a list
 * and every page of it. Someone who isn't in the story, and isn't a story admin, gets a message
 * saying so instead.
 */
export async function buildEntryListMessage(connection, interaction, { guildId, storyId, view = LIST_VIEW.LIVE, offset = 0 }) {
  const cfg = await getConfigValue(connection, LIST_CONFIG_KEYS, guildId);
  const standing = await readStoryStanding(connection, interaction, guildId, storyId);

  if (!standing.isStoryAdmin && standing.wasWriter) {
    log(`buildEntryListMessage: refused for ${interaction.user.username} (${interaction.user.id}) on story ${storyId}: no longer a writer`, { show: true, guildName: interaction?.guild?.name });
    return finalMessage(cfg.txtEditNotCurrentWriter);
  }

  const writerUserId = standing.isStoryAdmin ? null : interaction.user.id;
  const entries = await fetchStoryEntries(connection, storyId, offset, ENTRY_PAGE_SIZE, { view, writerUserId });
  const hasDeleted = view === LIST_VIEW.LIVE && await countDeletedEntries(connection, storyId, writerUserId) > 0;
  log(`buildEntryListMessage: ${view} list of story ${storyId} from ${offset} for ${interaction.user.username}, ${entries.length} row(s), storyAdmin=${standing.isStoryAdmin} hasDeleted=${hasDeleted}`, { show: false, guildName: interaction?.guild?.name });
  return renderEntryList(cfg, { entries, offset, view, isStoryAdmin: standing.isStoryAdmin, hasDeleted, storyId });
}

export const TURN_MODAL_CONFIG_KEYS = ['btnEditEnterTurn', 'lblTurnDeleteEntryTurn', 'txtTurnDeleteEntryPlaceholder'];

/** The Enter Turn Number box. */
export function buildEnterTurnModal(cfg, storyId) {
  return new ModalBuilder()
    .setCustomId(`story_edit_list_turn_submit_${storyId}`)
    .setTitle(cfg.btnEditEnterTurn)
    .addLabelComponents(
      new LabelBuilder()
        .setLabel(cfg.lblTurnDeleteEntryTurn)
        .setTextInputComponent(
          new TextInputBuilder()
            .setCustomId('turn_number')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(6)
            .setRequired(true)
            .setPlaceholder(cfg.txtTurnDeleteEntryPlaceholder)
        )
    );
}
