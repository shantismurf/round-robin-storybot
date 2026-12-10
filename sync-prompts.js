/**
 * sync-prompts.js
 * Syncs the /prompt library from db/prompt_files/*.json into the prompt_library table, the same
 * way sync-config.js syncs config: the files win. Missing prompts are inserted, prompts whose
 * text, author, link or hidden flag changed are updated, and rows in the table that no file
 * lists (new FFF prompts the weekly fffPromptFetch job added) are reported and left alone.
 *
 * Files:
 *   fff.json       [{ number, prompt_text, author, url, hidden }]  built by LeeAnn's fetch script
 *   storybot.json  { short: [...], long: [...], dialog: [...] }, each [{ number, prompt_text, hidden }]
 *
 * A row is matched on source plus number. FFF prompts get their kind from the word count (one word
 * is short, more is long). Our own prompts get the kind of the section they sit in.
 *
 * Runs before the bot logs in, so nothing here reaches Hub #logs: check the container log.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { formattedDate } from './utilities.js';

// Resolved from this file, not the working directory, so it works whatever folder node runs from.
export const PROMPT_FILES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'db', 'prompt_files');
export const PROMPT_KINDS = ['short', 'long', 'dialog'];
const PROMPT_TEXT_MAX = 255;

/** One word is a short prompt, anything longer is long. Used for FFF prompts. */
export function kindFromWordCount(text) {
  return String(text ?? '').trim().split(/\s+/).filter(Boolean).length <= 1 ? 'short' : 'long';
}

/**
 * Turns the two prompt files' contents into table rows. Returns { rows, problems }, where problems
 * lists entries that were skipped (no number, no text, text too long, or a duplicate number).
 */
export function buildPromptRows(fffEntries, storybotSections) {
  const rows = [];
  const problems = [];
  const seen = new Set();

  const add = (source, kind, entry, extra = {}) => {
    // Kept as text, exactly as the file has it: FFF's specials are numbered like 50(1) and 100.3.
    const number = String(entry?.number ?? '').trim();
    const text = typeof entry?.prompt_text === 'string' ? entry.prompt_text.trim() : '';
    const label = `${source} #${entry?.number ?? '?'}`;
    if (!/^[1-9]\d*(?:\.\d+|\(\d+\))?$/.test(number)) { problems.push(`${label}: no valid number`); return; }
    if (!text) { problems.push(`${label}: no prompt_text`); return; }
    if (text.length > PROMPT_TEXT_MAX) { problems.push(`${label}: prompt_text over ${PROMPT_TEXT_MAX} characters`); return; }
    const key = `${source}:${number}`;
    if (seen.has(key)) { problems.push(`${label}: number used twice, second one skipped`); return; }
    seen.add(key);
    rows.push({
      source, kind, source_number: number, prompt_text: text,
      author: extra.author ?? null, source_url: extra.source_url ?? null,
      is_hidden: entry.hidden ? 1 : 0,
    });
  };

  for (const entry of fffEntries ?? []) {
    add('fff', kindFromWordCount(entry?.prompt_text), entry, {
      author: typeof entry?.author === 'string' && entry.author.trim() ? entry.author.trim() : null,
      source_url: typeof entry?.url === 'string' && entry.url.trim() ? entry.url.trim() : null,
    });
  }
  for (const kind of PROMPT_KINDS) {
    for (const entry of storybotSections?.[kind] ?? []) add('storybot', kind, entry);
  }
  for (const section of Object.keys(storybotSections ?? {})) {
    if (!PROMPT_KINDS.includes(section)) problems.push(`storybot.json: unknown section "${section}" skipped`);
  }
  return { rows, problems };
}

/** Reads and parses both prompt files. A missing file counts as empty, a malformed one throws. */
export function readPromptFiles(dir = PROMPT_FILES_DIR) {
  const read = (name, empty) => {
    const file = path.join(dir, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : empty;
  };
  return { fff: read('fff.json', []), storybot: read('storybot.json', {}) };
}

/** The columns the sync compares and overwrites. kind is included so moving a prompt between sections sticks. */
const SYNCED_COLUMNS = ['kind', 'prompt_text', 'author', 'source_url', 'is_hidden'];

/**
 * Compares file rows with table rows. Pure, so it is unit-tested. Returns
 * { missing, changed: [{ row, was }], extras }.
 */
export function diffPromptRows(fileRows, dbRows) {
  const dbMap = new Map(dbRows.map(r => [`${r.source}:${r.source_number}`, r]));
  const missing = [];
  const changed = [];
  for (const row of fileRows) {
    const current = dbMap.get(`${row.source}:${row.source_number}`);
    if (!current) { missing.push(row); continue; }
    const differs = SYNCED_COLUMNS.some(col => String(current[col] ?? '') !== String(row[col] ?? ''));
    if (differs) changed.push({ row, was: current });
  }
  const fileKeys = new Set(fileRows.map(r => `${r.source}:${r.source_number}`));
  const extras = dbRows.filter(r => !fileKeys.has(`${r.source}:${r.source_number}`));
  return { missing, changed, extras };
}

export async function syncPrompts(connection, dir = PROMPT_FILES_DIR) {
  const { fff, storybot } = readPromptFiles(dir);
  const { rows, problems } = buildPromptRows(fff, storybot);
  console.log(`${formattedDate()}: Parsed ${rows.length} prompts from ${dir}`);
  for (const p of problems) console.log(`  ! ${p}`);

  const [dbRows] = await connection.execute(
    `SELECT source, source_number, kind, prompt_text, author, source_url, is_hidden FROM prompt_library`
  );
  const { missing, changed, extras } = diffPromptRows(rows, dbRows);

  if (missing.length === 0) {
    console.log('No missing prompts.');
  } else {
    console.log(`\nInserting ${missing.length} missing prompt(s).`);
    for (const r of missing) {
      await connection.execute(
        `INSERT IGNORE INTO prompt_library (source, kind, source_number, prompt_text, author, source_url, is_hidden)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [r.source, r.kind, r.source_number, r.prompt_text, r.author, r.source_url, r.is_hidden]
      );
    }
  }

  if (changed.length === 0) {
    console.log('No changed prompts.');
  } else {
    console.log(`\nUpdating ${changed.length} changed prompt(s):`);
    for (const { row: r, was } of changed) {
      console.log(`  ~ ${r.source} #${r.source_number}`);
      console.log(`      was: ${SYNCED_COLUMNS.map(c => `${c}=${was[c]}`).join(' | ')}`);
      console.log(`      now: ${SYNCED_COLUMNS.map(c => `${c}=${r[c]}`).join(' | ')}`);
      await connection.execute(
        `UPDATE prompt_library SET kind = ?, prompt_text = ?, author = ?, source_url = ?, is_hidden = ?
         WHERE source = ? AND source_number = ?`,
        [r.kind, r.prompt_text, r.author, r.source_url, r.is_hidden, r.source, r.source_number]
      );
    }
  }

  if (extras.length > 0) {
    console.log(`\nNote: ${extras.length} prompt(s) in the table but not in a prompt file (will not be touched):`);
    extras.forEach(r => console.log(`  ${r.source} #${r.source_number}${r.is_hidden ? ' (hidden)' : ''}: ${r.prompt_text}`));
  }
  return { inserted: missing.length, updated: changed.length, extras: extras.length, problems: problems.length };
}
