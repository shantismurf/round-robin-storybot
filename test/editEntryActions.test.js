// Delete and restore from a click to the database, and the /story read page behind the panel.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeRoutedConnection } from './_fakeConnection.js';
import { handleEditButton, handleEditModalSubmit, openEditSession } from '../story/edit.js';
import { buildPages, syncReadSession } from '../story/read.js';
import { replacePanel } from '../story/_editPanelReply.js';
import { applyStoryImport } from '../story/_importStory.js';
import { pendingEditData, pendingReadData } from '../story/_state.js';
import { EDIT_CHANGE_TYPE, WRITER_STATUS } from '../constants.js';

const click = (customId, over = {}) => {
  const sent = [];
  const record = how => async m => { sent.push([how, m]); return { id: 'followup-1' }; };
  const ix = {
    customId, sent, user: { id: '102', username: 'bo' }, guild: { id: '900', name: 'G' }, deferred: false, replied: false,
    member: { displayName: 'Bo', permissions: { has: () => false }, roles: { cache: { some: () => false } } },
    async deferUpdate() { assert.ok(!ix.deferred && !ix.replied, 'acknowledged twice'); ix.deferred = true; },
    editReply: record('edit'), followUp: record('followUp'), reply: record('reply'), deleteReply: record('delete'),
    ...over,
  };
  return ix;
};
const said = ix => ix.sent.filter(([, m]) => m.content).map(([how, m]) => [how, m.content]);

// A story with one entry, by Bo (102), whose database state the routes below read and change.
let db, conn;
beforeEach(() => {
  pendingEditData.clear();
  pendingReadData.clear();
  db = { status: 'confirmed', writer: WRITER_STATUS.ACTIVE, deletedBy: null, log: [] };
  conn = makeRoutedConnection([
    [/AS author_id/, () => [{ entry_status: db.status, story_id: 1, author_id: '102', deleted_by: db.deletedBy }]],
    [/ORDER BY joined_at/, [{ discord_user_id: '101' }]],
    [/SELECT sw_status/, () => [{ sw_status: db.writer }]],
    [/has_history/, () => [{
      story_entry_id: '5', content: 'Once.', entry_status: db.status, story_id: 1, author_name: 'Bo',
      guild_story_id: 12, title: 'Story', turn_number: 2, has_history: 0,
    }]],
    [/^UPDATE story_entry SET entry_status/, ([to, , from]) => {
      if (from !== undefined && db.status !== from) return { affectedRows: 0 };
      db.status = to;
      return { affectedRows: 1 };
    }],
    [/^INSERT INTO story_entry_edit/, ([entryId, userId, , type]) => {
      db.log.push([String(entryId), userId, type]);
      if (type === EDIT_CHANGE_TYPE.DELETE) db.deletedBy = userId;
      return { affectedRows: 1 };
    }],
    [/^UPDATE story_entry SET entry_order/, { affectedRows: 1 }],
    [/AS total_positions/, [{ entry_order: 2, story_id: 1, position: 2, total_positions: 4 }]],
  ]);
});

const open = async () => {
  const ix = click('list');
  ix.deferred = true;
  await openEditSession(conn, ix, { guildId: '900', storyId: 1, entryId: 5, source: 'list', fromList: true });
  return ix;
};
const press = async (customId, over) => { const ix = click(customId, over); await handleEditButton(conn, ix); return ix; };

describe('delete and restore', () => {
  test('Delete Entry asks first, and Cancel changes nothing', async () => {
    await open();
    await press('story_edit_manage_delete');
    await press('story_edit_delete_cancel');
    assert.equal(db.status, 'confirmed');
    assert.deepEqual(db.log, []);
  });

  test('confirming deletes it and records who did, in one transaction', async () => {
    await open();
    conn.calls.length = 0;
    const ix = await press('story_edit_delete_confirm_5');
    assert.equal(db.status, 'deleted');
    assert.deepEqual(db.log, [['5', '102', 'delete']]);
    const order = conn.calls.map(c => c.sql.trim().split(/\s+/)[0]);
    assert.deepEqual(order.slice(order.indexOf('BEGIN')), ['BEGIN', 'UPDATE', 'INSERT', 'COMMIT']);
    assert.deepEqual(said(ix), [['followUp', '✅ Entry deleted. Use **Restore Entry** to bring it back.']]);
  });

  test('a writer can restore what they deleted, and it gets its turn number back', async () => {
    await open();
    await press('story_edit_delete_confirm_5');
    await press('story_edit_manage_restore');
    assert.equal(db.status, 'confirmed');
    assert.deepEqual(db.log.map(l => l[2]), ['delete', 'restore']);
    assert.equal(pendingEditData.get('102').turnNumber, 2);
  });

  test('a writer cannot restore what someone else deleted', async () => {
    await open();
    Object.assign(db, { status: 'deleted', deletedBy: '101' });
    const ix = await press('story_edit_manage_restore');
    assert.equal(db.status, 'deleted');
    assert.deepEqual(said(ix), [['followUp', 'This entry was deleted by a story admin, so only a story admin can restore it.']]);
  });

  test('a confirmation left open from another entry deletes nothing', async () => {
    await open();
    await press('story_edit_delete_confirm_4');
    assert.equal(db.status, 'confirmed');
  });

  test('a writer who has just left loses the open panel, clicks and saves alike', async () => {
    await open();
    db.writer = WRITER_STATUS.LEFT;
    const refusal = 'Only current writers in this story can edit their entries.';
    assert.deepEqual(said(await press('story_edit_open_modal')), [['reply', refusal]]);
    assert.deepEqual(said(await press('story_edit_delete_confirm_5')), [['followUp', refusal]]);
    const save = click('story_edit_modal_5_p0', { fields: { getTextInputValue: () => 'Changed.' } });
    await handleEditModalSubmit(conn, save);
    assert.deepEqual(said(save), [['followUp', refusal]]);
    assert.equal(db.status, 'confirmed');
  });

  test('text from a box opened on another entry is not saved over this one', async () => {
    await open();
    const save = click('story_edit_modal_4_p0', { fields: { getTextInputValue: () => 'Changed.' } });
    await handleEditModalSubmit(conn, save);
    assert.equal(said(save)[0][0], 'reply');
  });

  test('Import Edited Story records its deletions and restores the same way', async () => {
    const plan = { rows: [{ entryId: '5', removed: true }, { entryId: '6', restored: true }], order: ['5', '6'], changedCount: 2, removals: 1, restorations: 1 };
    await applyStoryImport(conn, click('import'), { plan, storyId: 1, filename: 'x.txt' });
    assert.deepEqual(db.log, [['5', '102', 'delete'], ['6', '102', 'restore']]);
  });
});

describe('opened from /story read', () => {
  const readSession = () => {
    const entries = ['First.', 'Once.', 'Last.'].map((content, i) => ({
      story_entry_id: String(i + 4), content, word_count: 1, turn_number: i + 1, discord_display_name: 'Bo', original_author_id: '102',
    }));
    return {
      storyId: 1, userId: '102', wordCount: 3, currentPage: 1, title: 'Story', guildId: '900', pages: buildPages(entries, true),
      contentMap: new Map(entries.map(e => [e.story_entry_id, e.content])),
      ...Object.fromEntries(['btnEditOpen', 'btnExportNoBreaks', 'btnExportWithBreaks', 'btnExportForEditing', 'btnViewProposedTags', 'lblPageJumpOptionTurn', 'lblPageJumpPlaceholder'].map(k => [k, k])),
      footerTemplates: { lblEntryFooter: 'f', lblEntryFooterStory: 's', txtEntryEditedBy: 'e' },
    };
  };

  test('the panel is its own message, and replacing it never deletes the read page', async () => {
    const edit = click('story_read_edit_5');
    edit.deferred = true;
    await openEditSession(conn, edit, { guildId: '900', storyId: 1, entryId: 5, source: 'read', read: { session: readSession(), interaction: edit } });
    assert.deepEqual(edit.sent.map(([how]) => how), ['followUp']);
    const confirm = click('confirm');
    await replacePanel(confirm, pendingEditData.get('102'), { flags: 0 });
    assert.deepEqual(edit.sent.at(-1), ['delete', 'followup-1']);
    // The clicked message goes too: with no id, deleteReply means the message that was clicked.
    assert.deepEqual(confirm.sent.map(([how, m]) => [how, how === 'delete' ? m : null]), [['followUp', null], ['delete', undefined]]);
  });

  test('a save updates the page, its word count and the story total', async () => {
    const session = readSession();
    pendingReadData.set('102', session);
    const edit = click('story_read_edit_5');
    await syncReadSession(click('save'), { storyId: 1, entryId: '5', currentContent: 'Once upon a time.', read: { session, interaction: edit } });
    assert.equal(session.pages[1].content, 'Once upon a time.');
    assert.equal(session.pages[1].entryWordCount, 4);
    assert.equal(session.wordCount, 6);
    assert.deepEqual(edit.sent.map(([how]) => how), ['edit']);
  });

  test('an entry that grows a page keeps the reader and the later pages in place', async () => {
    const session = readSession();
    session.currentPage = 2;
    pendingReadData.set('102', session);
    await syncReadSession(click('save'), { storyId: 1, entryId: '5', currentContent: 'x'.repeat(5000), read: null });
    assert.equal(session.pages.length, 4);
    assert.equal(session.pages[session.currentPage].content, 'Last.');
  });

  test('past 15 minutes the redraw fails quietly', async () => {
    const session = readSession();
    pendingReadData.set('102', session);
    const edit = click('story_read_edit_5', { editReply: async () => { throw new Error('Invalid Webhook Token'); } });
    await syncReadSession(click('save'), { storyId: 1, entryId: '5', currentContent: 'New.', read: { session, interaction: edit } });
    assert.equal(session.pages[1].content, 'New.');
  });
});
