import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeFakeConnection } from './_fakeConnection.js';
import {
  parseMessageLink, validateBunnyInput, canEditBunny, bunnyPreview, buildBunnySummary, pageCount, clampPage,
  buildBunnyPanel, buildBunnyModal, buildDeleteConfirm, markBunnyUsed, listOpenBunnies, BUNNY_CONFIG_KEYS,
  BUNNIES_PER_PAGE, BUNNY_IDEA_MAX,
} from '../story/_plotBunny.js';

const GUILD = '111111111111111111';

// The real approved strings, read from the config files so a wording change can't break a
// template these tests depend on without the tests noticing.
function loadCfg() {
  const cfg = {};
  for (const file of fs.readdirSync('db/config_files')) {
    const sql = fs.readFileSync(`db/config_files/${file}`, 'utf8');
    for (const m of sql.matchAll(/\('([A-Za-z0-9]+)',\s*'((?:[^']|'')*)',\s*'en',\s*1\)/g)) {
      cfg[m[1]] = m[2].replace(/''/g, "'").replace(/\\n/g, '\n');
    }
  }
  return cfg;
}
const cfg = loadCfg();

const bunny = (id, over = {}) => ({
  bunny_id: id, guild_id: GUILD, idea_text: `Idea ${id}`, message_url: null,
  added_by: '42', added_by_name: 'Ana', created_at: new Date('2026-12-12T12:00:00Z'), ...over,
});

const panelJson = payload => JSON.stringify(payload.components.map(c => c.toJSON()));

describe('plot bunny config', () => {
  test('every key the feature reads exists', () => {
    for (const key of BUNNY_CONFIG_KEYS) assert.ok(key in cfg, `missing config key ${key}`);
  });
});

describe('parseMessageLink', () => {
  test('accepts this server\'s message links and normalises the host', () => {
    assert.equal(parseMessageLink(`https://discord.com/channels/${GUILD}/2/3`, GUILD), `https://discord.com/channels/${GUILD}/2/3`);
    assert.equal(parseMessageLink(` https://ptb.discordapp.com/channels/${GUILD}/2/3/ `, GUILD), `https://discord.com/channels/${GUILD}/2/3`);
  });
  test('rejects another server, a channel link and plain text', () => {
    assert.equal(parseMessageLink('https://discord.com/channels/999/2/3', GUILD), null);
    assert.equal(parseMessageLink(`https://discord.com/channels/${GUILD}/2`, GUILD), null);
    assert.equal(parseMessageLink('a dragon', GUILD), null);
  });
});

describe('validateBunnyInput', () => {
  test('needs an idea or a link', () => {
    assert.deepEqual(validateBunnyInput('  ', '', GUILD), { ok: false, errorKey: 'txtBunnyNeedIdeaOrLink' });
  });
  test('a bad link is refused even with an idea', () => {
    assert.equal(validateBunnyInput('idea', 'https://example.com', GUILD).errorKey, 'txtBunnyLinkInvalid');
  });
  test('either box alone is enough', () => {
    assert.deepEqual(validateBunnyInput('dragons', '', GUILD), { ok: true, ideaText: 'dragons', messageUrl: null });
    const linkOnly = validateBunnyInput('', `https://discord.com/channels/${GUILD}/2/3`, GUILD);
    assert.equal(linkOnly.ok, true);
    assert.equal(linkOnly.ideaText, null);
  });
  test('the idea is capped so idea plus link fits a story summary', () => {
    const long = validateBunnyInput('x'.repeat(2000), `https://discord.com/channels/${GUILD}/2/3`, GUILD);
    assert.equal(long.ideaText.length, BUNNY_IDEA_MAX);
    assert.ok(buildBunnySummary({ idea_text: long.ideaText, message_url: long.messageUrl }, cfg).length <= 1024);
  });
});

describe('canEditBunny', () => {
  test('the adder and Story Admins can edit, others cannot', () => {
    assert.equal(canEditBunny(bunny(1), '42', false), true);
    assert.equal(canEditBunny(bunny(1), '7', true), true);
    assert.equal(canEditBunny(bunny(1), '7', false), false);
  });
});

describe('summary and preview', () => {
  test('idea then link on its own line', () => {
    const url = `https://discord.com/channels/${GUILD}/2/3`;
    assert.equal(buildBunnySummary({ idea_text: 'Dragons', message_url: url }, cfg), `Dragons\n\n${url}`);
  });
  test('idea only and link only', () => {
    assert.equal(buildBunnySummary({ idea_text: 'Dragons', message_url: null }, cfg), 'Dragons');
    const url = `https://discord.com/channels/${GUILD}/2/3`;
    assert.equal(buildBunnySummary({ idea_text: null, message_url: url }, cfg), url);
  });
  test('a link-only bunny previews as the link-only label', () => {
    assert.equal(bunnyPreview(bunny(1, { idea_text: null }), cfg), cfg.txtBunnyOptionLinkOnly);
    assert.ok(bunnyPreview(bunny(1, { idea_text: 'y'.repeat(300) }), cfg).length <= 100);
  });
});

describe('paging', () => {
  test('page count and clamping', () => {
    assert.equal(pageCount(0), 1);
    assert.equal(pageCount(BUNNIES_PER_PAGE + 1), 2);
    assert.equal(clampPage(5, 3), 0);
    assert.equal(clampPage(-1, 30), 0);
  });
});

describe('buildBunnyPanel', () => {
  test('an empty list shows the empty text and only the Add button', () => {
    const json = panelJson(buildBunnyPanel(cfg, [], { userId: '42' }));
    assert.ok(json.includes('No bunnies yet!'));
    assert.ok(!json.includes('bunny_edit_select'));
    assert.ok(!json.includes('bunny_start_select'));
    assert.ok(json.includes('bunny_add_0'));
  });
  test('the Edit menu only lists bunnies this person may edit', () => {
    const rows = [bunny(1), bunny(2, { added_by: '7' })];
    const mine = buildBunnyPanel(cfg, rows, { userId: '42' }).components[0].toJSON();
    const editRow = mine.components.find(c => c.components?.[0]?.custom_id?.startsWith('bunny_edit_select'));
    assert.deepEqual(editRow.components[0].options.map(o => o.value), ['1']);
    const startRow = mine.components.find(c => c.components?.[0]?.custom_id?.startsWith('bunny_start_select'));
    assert.deepEqual(startRow.components[0].options.map(o => o.value), ['1', '2']);
    const admin = panelJson(buildBunnyPanel(cfg, rows, { userId: '9', isAdmin: true }));
    assert.ok(admin.includes('"value":"2"'));
  });
  test('a stranger with nothing of their own gets no Edit menu', () => {
    const json = panelJson(buildBunnyPanel(cfg, [bunny(1)], { userId: '9' }));
    assert.ok(!json.includes('bunny_edit_select'));
  });
  test('more than one page adds Prev and Next and the counter', () => {
    const rows = Array.from({ length: BUNNIES_PER_PAGE + 2 }, (_, i) => bunny(i + 1));
    const json = panelJson(buildBunnyPanel(cfg, rows, { userId: '42', page: 1 }));
    assert.ok(json.includes('bunny_page_0'));
    assert.ok(json.includes('Page 2 of 2'));
  });
  test('a link shows as Jump to message, and the stored name is used', () => {
    const url = `https://discord.com/channels/${GUILD}/2/3`;
    const json = panelJson(buildBunnyPanel(cfg, [bunny(1, { message_url: url, added_by_name: 'Bea' })], { userId: '42' }));
    assert.ok(json.includes(`[Jump to message](${url})`));
    assert.ok(json.includes('Added by Bea'));
  });
  test('a full page of long ideas stays inside the panel text limit', () => {
    const rows = Array.from({ length: BUNNIES_PER_PAGE }, (_, i) => bunny(i + 1, {
      idea_text: 'z'.repeat(900), message_url: `https://discord.com/channels/${GUILD}/22222222222222222/33333333333333333`,
      added_by_name: 'n'.repeat(100),
    }));
    // Discord caps the text of a whole Components V2 message at 4,000 characters.
    const container = buildBunnyPanel(cfg, rows, { userId: '42', notice: cfg.txtBunnyAdded }).components[0].toJSON();
    const total = container.components.reduce((n, c) => n + (c.content?.length ?? 0), 0);
    assert.ok(total <= 4000, `panel text is ${total} characters`);
  });
});

describe('modal and confirm', () => {
  test('only the edit modal has the Delete? checkbox', () => {
    const add = JSON.stringify(buildBunnyModal(cfg, { customId: 'bunny_add_modal_0' }).toJSON());
    assert.ok(!add.includes('bunny_delete'));
    const edit = JSON.stringify(buildBunnyModal(cfg, { customId: 'bunny_edit_modal_1_0', bunny: bunny(1) }).toJSON());
    assert.ok(edit.includes('bunny_delete'));
    assert.ok(edit.includes('Delete?'));
  });
  test('the right-click route pre-fills the link', () => {
    const url = `https://discord.com/channels/${GUILD}/2/3`;
    const json = JSON.stringify(buildBunnyModal(cfg, { customId: 'bunny_save_modal', link: url }).toJSON());
    assert.ok(json.includes(url));
  });
  test('the confirmation quotes the bunny and carries its id', () => {
    const json = panelJson(buildDeleteConfirm(cfg, bunny(5), 2));
    assert.ok(json.includes('> Idea 5'));
    assert.ok(json.includes('bunny_delete_confirm_5_2'));
  });
});

describe('data', () => {
  test('the list reads only this server\'s open bunnies', async () => {
    const conn = makeFakeConnection([[bunny(1)]]);
    await listOpenBunnies(conn, GUILD);
    assert.match(conn.calls[0].sql, /story_id IS NULL/);
    assert.deepEqual(conn.calls[0].params, [GUILD]);
  });
  test('markBunnyUsed only takes an open bunny', async () => {
    const conn = makeFakeConnection([{ affectedRows: 1 }]);
    assert.equal(await markBunnyUsed(conn, GUILD, 3, 77), 1);
    assert.match(conn.calls[0].sql, /story_id IS NULL/);
    assert.deepEqual(conn.calls[0].params, [77, 3, GUILD]);
  });
});
