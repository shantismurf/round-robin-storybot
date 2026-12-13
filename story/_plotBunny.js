/**
 * Plot bunnies: story ideas a server saves for later (3.16.0). One table, plot_bunny (migration
 * 032). A bunny is on its server's list while story_id is NULL. Starting a story from it sets
 * story_id, which takes it off the list and keeps the row.
 *
 * This file holds the data access, the pure checks and the panel/modal builders. The Discord
 * handlers that use them live in commands/bunny.js and commands/bunnySave.js.
 */
import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ContainerBuilder,
  TextDisplayBuilder, SeparatorBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
  LabelBuilder, CheckboxBuilder, MessageFlags,
} from 'discord.js';
import { replaceTemplateVariables, discordTimestamp, log } from '../utilities.js';

export const BUNNIES_PER_PAGE = 8;          // a full page of long ideas stays inside the 4,000 characters a panel can show
export const BUNNY_IDEA_MAX = 900;          // idea plus link must fit the 1,024-character story summary
export const BUNNY_LINK_MAX = 200;
const LIST_IDEA_MAX = 180;
const OPTION_LABEL_MAX = 100;               // Discord's select option label cap

export const BUNNY_CONFIG_KEYS = [
  'txtBunnyPanelTitle', 'txtBunnyPanelIntro', 'txtBunnyListLine', 'txtBunnyListEmpty', 'btnBunnyAdd',
  'txtBunnyEditMenuPlaceholder', 'txtBunnyStartMenuPlaceholder', 'txtBunnyOptionLinkOnly',
  'txtBunnyModalAddTitle', 'txtBunnyModalEditTitle', 'lblBunnyIdea', 'txtBunnyIdeaPlaceholder',
  'lblBunnyLink', 'txtBunnyLinkPlaceholder', 'txtDeleteQuestionMark', 'txtBunnyAdded', 'txtBunnyUpdated',
  'txtBunnyDeleteConfirm', 'txtBunnyDeleted', 'txtBunnySummaryTemplate', 'txtBunnyNeedIdeaOrLink',
  'txtBunnyLinkInvalid', 'txtBunnyNotFound', 'btnConfirmDelete', 'btnCancel', 'btnPrev', 'btnNext',
  'lblPageJumpPlaceholder', 'txtUnknownWriter', 'txtActionCancelled', 'txtActionFailed',
];

// ─── Pure checks ─────────────────────────────────────────────────────────────

const MESSAGE_LINK = /^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d+)\/(\d+)\/(\d+)\/?$/i;

/** A link to a message in this server, normalised to https://discord.com/..., or null. */
export function parseMessageLink(raw, guildId) {
  const match = MESSAGE_LINK.exec(String(raw ?? '').trim());
  if (!match || match[1] !== String(guildId)) return null;
  return `https://discord.com/channels/${match[1]}/${match[2]}/${match[3]}`;
}

/**
 * Checks what the add/edit modal sent. Either box alone is enough. Returns the cleaned values,
 * or the config key of the message to show.
 */
export function validateBunnyInput(ideaRaw, linkRaw, guildId) {
  const ideaText = String(ideaRaw ?? '').replace(/\r\n/g, '\n').trim().slice(0, BUNNY_IDEA_MAX);
  const linkText = String(linkRaw ?? '').trim();
  if (!ideaText && !linkText) return { ok: false, errorKey: 'txtBunnyNeedIdeaOrLink' };
  let messageUrl = null;
  if (linkText) {
    messageUrl = parseMessageLink(linkText, guildId);
    if (!messageUrl) return { ok: false, errorKey: 'txtBunnyLinkInvalid' };
  }
  return { ok: true, ideaText: ideaText || null, messageUrl };
}

/** People edit their own bunnies; Story Admins (and so server admins) edit any. */
export function canEditBunny(bunny, userId, isAdmin) {
  return isAdmin || String(bunny.added_by) === String(userId);
}

function trimTo(text, max) {
  const flat = String(text).replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** The short form used for select options and the delete confirmation. */
export function bunnyPreview(bunny, cfg) {
  return bunny.idea_text ? trimTo(bunny.idea_text, OPTION_LABEL_MAX) : cfg.txtBunnyOptionLinkOnly;
}

/** What lands in the /story add panel's Summary. */
export function buildBunnySummary(bunny, cfg) {
  const map = { idea_text: bunny.idea_text ?? '' };
  if (bunny.message_url) map.message_url = bunny.message_url;
  return replaceTemplateVariables(cfg.txtBunnySummaryTemplate, map).trim();
}

export function pageCount(total) {
  return Math.max(1, Math.ceil(total / BUNNIES_PER_PAGE));
}

export function clampPage(page, total) {
  const n = Number.isInteger(page) ? page : parseInt(page, 10) || 0;
  return Math.min(Math.max(0, n), pageCount(total) - 1);
}

// ─── Data ────────────────────────────────────────────────────────────────────

const BUNNY_COLUMNS = 'bunny_id, guild_id, idea_text, message_url, added_by, added_by_name, created_at';

/** The server's open bunnies, newest first. */
export async function listOpenBunnies(connection, guildId) {
  const [rows] = await connection.execute(
    `SELECT ${BUNNY_COLUMNS} FROM plot_bunny WHERE guild_id = ? AND story_id IS NULL ORDER BY created_at DESC, bunny_id DESC`,
    [guildId]
  );
  return rows;
}

/** One open bunny of this server, or null when it was deleted or turned into a story. */
export async function getOpenBunny(connection, guildId, bunnyId) {
  const [rows] = await connection.execute(
    `SELECT ${BUNNY_COLUMNS} FROM plot_bunny WHERE bunny_id = ? AND guild_id = ? AND story_id IS NULL`,
    [bunnyId, guildId]
  );
  return rows[0] ?? null;
}

export async function insertBunny(connection, { guildId, ideaText, messageUrl, addedBy, addedByName }) {
  const [result] = await connection.execute(
    `INSERT INTO plot_bunny (guild_id, idea_text, message_url, added_by, added_by_name) VALUES (?, ?, ?, ?, ?)`,
    [guildId, ideaText, messageUrl, String(addedBy), addedByName ? String(addedByName).slice(0, 100) : null]
  );
  return result.insertId;
}

export async function updateBunny(connection, { guildId, bunnyId, ideaText, messageUrl, updatedBy }) {
  const [result] = await connection.execute(
    `UPDATE plot_bunny SET idea_text = ?, message_url = ?, updated_by = ?, updated_at = NOW() WHERE bunny_id = ? AND guild_id = ? AND story_id IS NULL`,
    [ideaText, messageUrl, String(updatedBy), bunnyId, guildId]
  );
  return result.affectedRows;
}

export async function deleteBunny(connection, guildId, bunnyId) {
  const [result] = await connection.execute(
    `DELETE FROM plot_bunny WHERE bunny_id = ? AND guild_id = ? AND story_id IS NULL`,
    [bunnyId, guildId]
  );
  return result.affectedRows;
}

/** Takes the bunny off the list once its story exists. 0 when someone deleted or used it meanwhile. */
export async function markBunnyUsed(connection, guildId, bunnyId, storyId) {
  const [result] = await connection.execute(
    `UPDATE plot_bunny SET story_id = ? WHERE bunny_id = ? AND guild_id = ? AND story_id IS NULL`,
    [storyId, bunnyId, guildId]
  );
  return result.affectedRows;
}

// ─── Builders ────────────────────────────────────────────────────────────────

function listLine(cfg, bunny, position) {
  const map = {
    position: String(position),
    idea_text: bunny.idea_text ? trimTo(bunny.idea_text, LIST_IDEA_MAX) : '',
    added_by_name: bunny.added_by_name || cfg.txtUnknownWriter,
    added_at: discordTimestamp(new Date(bunny.created_at).getTime(), 'D'),
  };
  if (bunny.message_url) map.message_url = bunny.message_url;
  return replaceTemplateVariables(cfg.txtBunnyListLine, map);
}

function optionFor(cfg, bunny) {
  return { label: bunnyPreview(bunny, cfg), value: String(bunny.bunny_id) };
}

/**
 * The private /bunny panel: the page's bunnies, Add a Bunny, the Edit and Start a story menus,
 * and paging. `notice` is a one-line result shown above the title (saved, updated, deleted).
 */
export function buildBunnyPanel(cfg, bunnies, { page = 0, userId, isAdmin = false, notice = null } = {}) {
  const current = clampPage(page, bunnies.length);
  const total = pageCount(bunnies.length);
  const start = current * BUNNIES_PER_PAGE;
  const onPage = bunnies.slice(start, start + BUNNIES_PER_PAGE);

  const container = new ContainerBuilder();
  if (notice) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(notice));
    container.addSeparatorComponents(new SeparatorBuilder());
  }
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`${cfg.txtBunnyPanelTitle}\n${cfg.txtBunnyPanelIntro}`));
  container.addSeparatorComponents(new SeparatorBuilder());

  const listText = onPage.length
    ? onPage.map((b, i) => listLine(cfg, b, start + i + 1)).join('\n\n')
    : cfg.txtBunnyListEmpty;
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(listText));

  const editable = onPage.filter(b => canEditBunny(b, userId, isAdmin));
  if (editable.length) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`bunny_edit_select_${current}`)
        .setPlaceholder(cfg.txtBunnyEditMenuPlaceholder)
        .addOptions(editable.map(b => optionFor(cfg, b)))
    ));
  }
  if (onPage.length) {
    container.addActionRowComponents(new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`bunny_start_select_${current}`)
        .setPlaceholder(cfg.txtBunnyStartMenuPlaceholder)
        .addOptions(onPage.map(b => optionFor(cfg, b)))
    ));
  }

  container.addSeparatorComponents(new SeparatorBuilder());
  const buttons = [
    new ButtonBuilder().setCustomId(`bunny_add_${current}`).setLabel(cfg.btnBunnyAdd).setStyle(ButtonStyle.Primary),
  ];
  if (total > 1) {
    buttons.push(
      new ButtonBuilder().setCustomId(`bunny_page_${current - 1}`).setLabel(cfg.btnPrev).setStyle(ButtonStyle.Secondary).setDisabled(current === 0),
      new ButtonBuilder().setCustomId(`bunny_page_${current + 1}`).setLabel(cfg.btnNext).setStyle(ButtonStyle.Secondary).setDisabled(current >= total - 1),
    );
  }
  container.addActionRowComponents(new ActionRowBuilder().addComponents(buttons));
  if (total > 1) {
    container.addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `-# ${replaceTemplateVariables(cfg.lblPageJumpPlaceholder, { page: String(current + 1), total: String(total) })}`
    ));
  }

  log(`buildBunnyPanel: ${bunnies.length} bunnies, page ${current + 1}/${total}, ${editable.length} editable`, { show: false });
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}

/**
 * The add/edit modal. Edit mode fills both boxes and adds the Delete? checkbox. `link` pre-fills
 * the link box for the right-click route.
 */
export function buildBunnyModal(cfg, { customId, bunny = null, link = null }) {
  const isEdit = !!bunny;
  const idea = new TextInputBuilder()
    .setCustomId('bunny_idea')
    .setLabel(cfg.lblBunnyIdea)
    .setStyle(TextInputStyle.Paragraph)
    .setPlaceholder(cfg.txtBunnyIdeaPlaceholder)
    .setRequired(false)
    .setMaxLength(BUNNY_IDEA_MAX);
  if (bunny?.idea_text) idea.setValue(bunny.idea_text);

  const linkInput = new TextInputBuilder()
    .setCustomId('bunny_link')
    .setLabel(cfg.lblBunnyLink)
    .setStyle(TextInputStyle.Short)
    .setPlaceholder(cfg.txtBunnyLinkPlaceholder)
    .setRequired(false)
    .setMaxLength(BUNNY_LINK_MAX);
  const linkValue = bunny?.message_url ?? link;
  if (linkValue) linkInput.setValue(linkValue);

  const modal = new ModalBuilder()
    .setCustomId(customId)
    .setTitle(isEdit ? cfg.txtBunnyModalEditTitle : cfg.txtBunnyModalAddTitle)
    .addComponents(new ActionRowBuilder().addComponents(idea), new ActionRowBuilder().addComponents(linkInput));
  if (isEdit) {
    modal.addLabelComponents(new LabelBuilder()
      .setLabel(cfg.txtDeleteQuestionMark)
      .setCheckboxComponent(new CheckboxBuilder().setCustomId('bunny_delete')));
  }
  return modal;
}

/** The confirmation that replaces the panel when Delete? was ticked. */
export function buildDeleteConfirm(cfg, bunny, page) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      replaceTemplateVariables(cfg.txtBunnyDeleteConfirm, { idea_preview: bunnyPreview(bunny, cfg) })
    ))
    .addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`bunny_delete_confirm_${bunny.bunny_id}_${page}`).setLabel(cfg.btnConfirmDelete).setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId(`bunny_delete_cancel_${page}`).setLabel(cfg.btnCancel).setStyle(ButtonStyle.Secondary),
    ));
  return { components: [container], flags: MessageFlags.IsComponentsV2 };
}
