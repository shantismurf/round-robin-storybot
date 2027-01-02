import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { makeFakeConnection, makeRoutedConnection, shippedConfig } from './_fakeConnection.js';
import { buildEnterTurnModal, buildEntryListMessage, ENTRY_PAGE_SIZE, fetchStoryEntries, renderEntryList } from '../story/_manageEntriesList.js';
import { handleEnterTurnSubmit } from '../story/_manageEntries.js';
import { EDIT_CHANGE_TYPE, ENTRY_STATUS, WRITER_STATUS } from '../constants.js';

const cfg = shippedConfig();
const entry = (over = {}) => ({ story_entry_id: 1, preview: 'Once upon\na time', word_count: 42, writer_name: 'Alice', turn_number: 3, ...over });
const many = n => Array.from({ length: n }, (_, i) => entry({ story_entry_id: i + 1 }));
const list = (over = {}) => renderEntryList(cfg, { entries: [entry()], offset: 0, view: 'live', isStoryAdmin: true, hasDeleted: false, storyId: 55, ...over });

const walk = c => [c, ...(c.components ?? []).flatMap(walk)];
const nodes = msg => msg.components.flatMap(c => walk(c.toJSON()));
const heading = msg => nodes(msg).find(n => n.type === 10).content;
const select = msg => nodes(msg).find(n => n.options);
const buttons = msg => nodes(msg).filter(n => n.type === 2).map(n => n.custom_id);

describe('fetchStoryEntries', () => {
  const paramsOf = async opts => {
    const conn = makeFakeConnection([[]]);
    await fetchStoryEntries(conn, 55, 25, ENTRY_PAGE_SIZE, opts);
    return conn.calls[0];
  };
  const C = ENTRY_STATUS.CONFIRMED;

  // Both the filter and the numbering count live entries only, so the numbers match /story read.
  test('a story admin: every live entry', async () => {
    assert.deepEqual((await paramsOf({})).params, [C, 55, C, 26, 25]);
  });
  test('a writer: their own live entries', async () => {
    assert.deepEqual((await paramsOf({ writerUserId: '7' })).params, [C, 55, C, '7', 26, 25]);
  });
  test('a story admin: every deleted entry', async () => {
    assert.deepEqual((await paramsOf({ view: 'deleted' })).params, [C, 55, ENTRY_STATUS.DELETED, 26, 25]);
  });
  test('a writer: only their own entries that they deleted themselves', async () => {
    const { sql, params } = await paramsOf({ view: 'deleted', writerUserId: '7' });
    assert.deepEqual(params, [C, 55, ENTRY_STATUS.DELETED, '7', EDIT_CHANGE_TYPE.DELETE, '7', 26, 25]);
    assert.match(sql, /see_del\.edited_by/);
  });
});

describe('renderEntryList', () => {
  test('the story admin list', () => {
    const msg = list();
    assert.equal(msg.flags, MessageFlags.IsComponentsV2);
    assert.equal(heading(msg), 'Manage Any Entry — select an entry to edit:');
    assert.equal(select(msg).custom_id, 'story_edit_list_select_live_55');
    assert.equal(select(msg).options[0].label, 'Turn 3 — Alice — 42 words — Once upon a time');
    assert.deepEqual(buttons(msg), ['story_edit_list_turn_55', 'story_import_story_55']);
  });

  // The whole-story upload rewrites every entry, so it never appears on a writer's list.
  test("a writer's list", () => {
    const msg = list({ isStoryAdmin: false, hasDeleted: true });
    assert.equal(heading(msg), 'Edit Your Entry — select an entry to edit:');
    assert.equal(select(msg).options[0].label, 'Turn 3 — 42 words — Once upon a time');
    assert.deepEqual(buttons(msg), ['story_edit_list_turn_55', 'story_edit_list_open_deleted_55']);
  });

  test('the deleted list leaves out turn numbers and leads back', () => {
    const msg = list({ view: 'deleted' });
    assert.equal(heading(msg), 'Deleted Entries — select an entry to restore:');
    assert.equal(select(msg).custom_id, 'story_edit_list_select_deleted_55');
    assert.equal(select(msg).options[0].label, 'Alice — 42 words — Once upon a time');
    assert.deepEqual(buttons(msg), ['story_edit_list_open_live_55']);
  });

  test('with every entry deleted, Deleted Entries is still there', () => {
    const msg = list({ entries: [], hasDeleted: true });
    assert.equal(select(msg), undefined);
    assert.deepEqual(buttons(msg), ['story_edit_list_open_deleted_55']);
  });

  test('a full page has no "more" option, and one past it swaps an entry for one', () => {
    assert.equal(select(list({ entries: many(ENTRY_PAGE_SIZE) })).options.length, 25);
    const { options } = select(list({ entries: many(ENTRY_PAGE_SIZE + 1), offset: 24 }));
    assert.equal(options.length, 25);
    assert.equal(options.at(-1).value, '__entrypage__48');
    assert.equal(options.at(-1).label, 'More entries (49+)...');
  });
});

const person = (over = {}) => {
  const sent = [];
  return {
    user: { id: '102', username: 'bo' }, guild: { id: '900', name: 'G' }, sent, deferred: false,
    member: { permissions: { has: () => false }, roles: { cache: { some: () => false } } },
    async deferUpdate() { this.deferred = true; },
    async editReply(m) { sent.push(['edit', m]); },
    async followUp(m) { sent.push(['followUp', m]); return { id: '1' }; },
    ...over,
  };
};

describe('buildEntryListMessage', () => {
  const routes = (sw_status, extra = []) => makeRoutedConnection([
    [/ORDER BY joined_at/, [{ discord_user_id: '101' }]],
    [/SELECT sw_status/, sw_status === null ? [] : [{ sw_status }]],
    ...extra,
  ]);
  const build = conn => buildEntryListMessage(conn, person(), { guildId: '900', storyId: 55 });

  test('someone who left is told why, and their entries are not read', async () => {
    const conn = routes(WRITER_STATUS.LEFT);
    assert.equal(heading(await build(conn)), 'Only current writers in this story can edit their entries.');
    assert.equal(conn.calls.length, 2);
  });
  test('Deleted Entries appears only when there are some to show', async () => {
    const withDeleted = cnt => build(routes(WRITER_STATUS.ACTIVE, [[/COUNT\(\*\) AS cnt/, [{ cnt }]], [/LIMIT \? OFFSET/, [entry()]]]));
    assert.ok(buttons(await withDeleted(1)).includes('story_edit_list_open_deleted_55'));
    assert.ok(!buttons(await withDeleted(0)).includes('story_edit_list_open_deleted_55'));
  });
});

describe('Enter Turn Number', () => {
  test('the box', () => {
    const json = buildEnterTurnModal(cfg, 55).toJSON();
    assert.equal(json.title, 'Enter Turn Number');
    assert.equal(json.components[0].label, 'Turn number (as shown in /story read)');
  });

  for (const typed of ['0', '7', 'eight', '3abc', '-1']) {
    test(`"${typed}" in a six-turn story is refused with the range`, async () => {
      const who = person({ customId: 'story_edit_list_turn_submit_55', fields: { getTextInputValue: () => typed } });
      await handleEnterTurnSubmit(makeRoutedConnection([[/COUNT\(\*\) AS cnt/, [{ cnt: 6 }]]]), who);
      assert.deepEqual(who.sent.map(([how, m]) => [how, m.content]), [['followUp', '❌ Enter a turn number between 1 and 6.']]);
    });
  }
});
