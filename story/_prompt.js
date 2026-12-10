/**
 * story/_prompt.js — the /prompt picker and its embed.
 *
 * Prompts live in prompt_library (synced from db/prompt_files/*.json by sync-prompts.js, plus new
 * Flash Fiction Friday prompts added by story/_fffFetch.js). This module picks one at random for a
 * filter, keeps a server from seeing the same prompt again too soon, and builds the reply.
 *
 * Filters (the /prompt type option):
 *   short   every one-word prompt, ours and FFF's
 *   long    two words or more: first picks FFF or ours 50/50, then a prompt from that side, so the
 *           mix holds whatever the list sizes are
 *   dialog  our dialog lines
 *   fff     every FFF prompt, any length
 *   all     no filter: the whole library
 */

import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { getConfigValue, replaceTemplateVariables, configColor } from '../utilities.js';

export const PROMPT_FILTERS = ['short', 'long', 'dialog', 'fff', 'all'];
export const PROMPT_HISTORY_MAX = 25;
export const PROMPT_CONFIG_KEYS = ['txtPromptFffCredit', 'txtPromptTypeLine', 'btnPromptTryAgain', 'cfgBrandColor'];

// guildId:filter -> prompt_ids shown most recently, newest last. In memory only, so it starts fresh
// after a restart, like the read panel's page.
const recentPrompts = new Map();

/** The WHERE clause for one pool of visible prompts. */
function poolWhere(pool) {
  switch (pool) {
    case 'short': return { sql: `kind = 'short'`, params: [] };
    case 'dialog': return { sql: `kind = 'dialog'`, params: [] };
    case 'fff': return { sql: `source = 'fff'`, params: [] };
    case 'longFff': return { sql: `kind = 'long' AND source = 'fff'`, params: [] };
    case 'longOurs': return { sql: `kind = 'long' AND source <> 'fff'`, params: [] };
    default: return { sql: '1 = 1', params: [] };
  }
}

async function loadPool(connection, pool) {
  const { sql, params } = poolWhere(pool);
  const [rows] = await connection.execute(
    `SELECT prompt_id, source, kind, source_number, prompt_text, author, source_url
     FROM prompt_library WHERE is_hidden = 0 AND ${sql}`,
    params
  );
  return rows;
}

/** How many recent picks to hold back: 25, or half the pool when the pool is small. */
export function historyLimit(poolSize) {
  return Math.min(PROMPT_HISTORY_MAX, Math.floor(poolSize / 2));
}

/**
 * Picks one row, skipping the ones in recentIds when that leaves anything to pick. Pure (random
 * comes in as a function), so it is unit-tested.
 */
export function choosePrompt(rows, recentIds = [], random = Math.random) {
  if (!rows.length) return null;
  const recent = new Set(recentIds.slice(-historyLimit(rows.length)));
  const fresh = rows.filter(r => !recent.has(r.prompt_id));
  const pool = fresh.length ? fresh : rows;
  return pool[Math.floor(random() * pool.length)];
}

/** Adds a pick to a server's history for a filter, trimmed to the longest limit any pool uses. */
export function rememberPrompt(guildId, filter, promptId) {
  const key = `${guildId}:${filter}`;
  const list = recentPrompts.get(key) ?? [];
  list.push(promptId);
  while (list.length > PROMPT_HISTORY_MAX) list.shift();
  recentPrompts.set(key, list);
}

export function recentPromptIds(guildId, filter) {
  return recentPrompts.get(`${guildId}:${filter}`) ?? [];
}

/** Test hook: forget every server's history. */
export function clearPromptHistory() {
  recentPrompts.clear();
}

/**
 * Picks a prompt for a server and filter and records it. Returns the row, or null when the
 * filter has nothing visible to offer.
 */
export async function pickPrompt(connection, guildId, filter, random = Math.random) {
  const key = PROMPT_FILTERS.includes(filter) ? filter : 'all';
  let rows;
  if (key === 'long') {
    // Pick the side first, so FFF's 300-odd long prompts don't drown out our own list.
    const fffFirst = random() < 0.5;
    rows = await loadPool(connection, fffFirst ? 'longFff' : 'longOurs');
    if (!rows.length) rows = await loadPool(connection, fffFirst ? 'longOurs' : 'longFff');
  } else {
    rows = await loadPool(connection, key);
  }
  const row = choosePrompt(rows, recentPromptIds(guildId, key), random);
  if (row) rememberPrompt(guildId, key, row.prompt_id);
  return row;
}

/** "dialog" -> "Dialog", for the Prompt Type line. */
export function titleCaseKind(kind) {
  const s = String(kind ?? '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// Little words title case keeps lowercase unless they come first or last.
const TITLE_SMALL_WORDS = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'for', 'so', 'yet',
  'as', 'at', 'by', 'in', 'of', 'off', 'on', 'per', 'to', 'via', 'vs']);

/**
 * Title case for display: "the last train home" -> "The Last Train Home", "BY CANDLELIGHT" ->
 * "By Candlelight", "children of the night" -> "Children of the Night". Each part of a hyphenated
 * word is capitalized, and leading quotes or punctuation are skipped ("'it'?" -> "'It'?").
 */
export function titleCasePrompt(text) {
  const words = String(text ?? '').toLowerCase().split(' ');
  const capitalize = w => w.replace(/[a-z]/, c => c.toUpperCase());
  return words.map((word, i) => {
    const bare = word.replace(/[^a-z']/g, '');
    if (i > 0 && i < words.length - 1 && TITLE_SMALL_WORDS.has(bare)) return word;
    return word.split('-').map(capitalize).join('-');
  }).join(' ');
}

/** The embed description: the prompt as a heading, then its FFF credit or its type. */
export function buildPromptDescription(cfg, row) {
  const credit = row.source === 'fff'
    ? replaceTemplateVariables(cfg.txtPromptFffCredit, {
      number: String(row.source_number),
      author: row.author ?? '',
      url: row.source_url ?? '',
    })
    : replaceTemplateVariables(cfg.txtPromptTypeLine, { type: titleCaseKind(row.kind) });
  // Dialogue lines read as sentences, so only they keep the text exactly as written.
  const text = row.kind === 'dialog' ? row.prompt_text : titleCasePrompt(row.prompt_text);
  return `## ${text}\n${credit}`;
}

export function buildPromptEmbed(cfg, row) {
  const embed = new EmbedBuilder().setDescription(buildPromptDescription(cfg, row));
  const color = configColor(cfg, 'cfgBrandColor', 'buildPromptEmbed');
  if (color !== null) embed.setColor(color);
  return embed;
}

/**
 * The Try again button. The filter and the asker's id ride in the custom id, so a click works
 * after a restart and the handler knows whether to reroll in place or post a fresh prompt.
 */
export function buildTryAgainRow(cfg, filter, askerId) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`prompt_again_${filter}_${askerId}`)
      .setLabel(cfg.btnPromptTryAgain)
      .setStyle(ButtonStyle.Primary)
  );
}

/** Parses prompt_again_<filter>_<askerId>. Returns null for anything else. */
export function parseTryAgainId(customId) {
  const match = /^prompt_again_([a-z]+)_(\d+)$/.exec(customId ?? '');
  if (!match || !PROMPT_FILTERS.includes(match[1])) return null;
  return { filter: match[1], askerId: match[2] };
}

/** Picks a prompt and builds the full message payload, or returns null when none is left. */
export async function buildPromptMessage(connection, guildId, filter, askerId) {
  const row = await pickPrompt(connection, guildId, filter);
  if (!row) return null;
  const cfg = await getConfigValue(connection, PROMPT_CONFIG_KEYS, guildId);
  return {
    row,
    payload: { embeds: [buildPromptEmbed(cfg, row)], components: [buildTryAgainRow(cfg, filter, askerId)] },
  };
}

export function describePrompt(row) {
  return `${row.source} #${row.source_number} (prompt_id ${row.prompt_id}, ${row.kind}): ${row.prompt_text}`;
}
