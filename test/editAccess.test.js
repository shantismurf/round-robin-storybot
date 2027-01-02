import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { EDIT_ACTION as A, readEntryAccess, refusalFor } from '../story/_editAccess.js';
import { actionForClick } from '../story/edit.js';
import { makeRoutedConnection } from './_fakeConnection.js';
import { WRITER_STATUS } from '../constants.js';

const access = over => ({ isStoryAdmin: false, isCurrentWriter: false, isAuthor: false, deletedBySelf: false, entryStatus: 'confirmed', ...over });
const PEOPLE = {
  writer: access({ isCurrentWriter: true, isAuthor: true }),
  former: access({ isAuthor: true }),
  otherWriter: access({ isCurrentWriter: true }),
  storyAdmin: access({ isStoryAdmin: true }),
};
const NOT_YOURS = 'txtEditNotAuthorized';
const NOT_CURRENT = 'txtEditNotCurrentWriter';

// The rights table LeeAnn approved on 2027-01-02, on a live entry. null is yes.
const LIVE = {
  //                    writer      former       otherWriter storyAdmin
  [A.VIEW]:            [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.EDIT]:            [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.HISTORY]:         [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.RESTORE_VERSION]: [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.REPOST]:          [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.EXPORT]:          [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.IMPORT]:          [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.DELETE]:          [null,       NOT_CURRENT, NOT_YOURS, null],
  [A.CHANGE_ORDER]:    [NOT_YOURS,  NOT_YOURS,   NOT_YOURS, null],
  [A.CHANGE_WRITER]:   [NOT_YOURS,  NOT_YOURS,   NOT_YOURS, null],
  [A.NEXT_ENTRY]:      [NOT_YOURS,  NOT_YOURS,   NOT_YOURS, null],
};

describe('refusalFor: a live entry', () => {
  for (const [action, expected] of Object.entries(LIVE)) {
    Object.keys(PEOPLE).forEach((person, i) => {
      test(`${person}: ${action}`, () => assert.equal(refusalFor(PEOPLE[person], action), expected[i]));
    });
  }
  test('there is nothing to restore', () => {
    assert.equal(refusalFor(PEOPLE.storyAdmin, A.RESTORE), 'txtManageEntryAlreadyConfirmed');
  });
  test('an entry that no longer exists', () => assert.equal(refusalFor(null, A.VIEW), 'txtEditEntryNotFound'));
});

describe('refusalFor: a deleted entry', () => {
  const deleted = (person, over = {}) => ({ ...PEOPLE[person], entryStatus: 'deleted', ...over });

  test('changes are off for everyone until it is restored', () => {
    for (const action of [A.EDIT, A.REPOST, A.IMPORT, A.DELETE, A.CHANGE_ORDER, A.CHANGE_WRITER]) {
      assert.equal(refusalFor(deleted('storyAdmin'), action), 'txtManageEntryAlreadyDeleted', action);
    }
    assert.equal(refusalFor(deleted('storyAdmin'), A.EXPORT), null);
    assert.equal(refusalFor(deleted('storyAdmin'), A.HISTORY), null);
  });

  // Restoring a version from History brings the entry back too, so both follow the same rule.
  for (const action of [A.RESTORE, A.RESTORE_VERSION]) {
    test(`${action}: a writer only what they deleted, a story admin anything`, () => {
      assert.equal(refusalFor(deleted('writer', { deletedBySelf: true }), action), null);
      assert.equal(refusalFor(deleted('writer'), action), 'txtEditRestoreNotAllowed');
      assert.equal(refusalFor(deleted('former', { deletedBySelf: true }), action), NOT_CURRENT);
      assert.equal(refusalFor(deleted('storyAdmin'), action), null);
    });
  }
});

describe('readEntryAccess', () => {
  const person = ({ id = '102', manageServer = false, roles = [] } = {}) => ({
    user: { id, username: 'bo' },
    member: { permissions: { has: () => manageServer }, roles: { cache: { some: fn => roles.map(name => ({ name })).some(fn) } } },
  });
  const read = (who, { status = WRITER_STATUS.ACTIVE, creator = '101', deletedBy = null, author = '102' } = {}) =>
    readEntryAccess(makeRoutedConnection([
      [/AS author_id/, [{ entry_status: 'confirmed', story_id: 1, author_id: author, deleted_by: deletedBy }]],
      [/ORDER BY joined_at/, [{ discord_user_id: creator }]],
      [/SELECT sw_status/, status === null ? [] : [{ sw_status: status }]],
    ]), who, '900', 5);

  test('active and paused are current, left and removed are not', async () => {
    const isCurrent = async status => (await read(person(), { status })).isCurrentWriter;
    assert.equal(await isCurrent(WRITER_STATUS.ACTIVE), true);
    assert.equal(await isCurrent(WRITER_STATUS.PAUSED), true);
    assert.equal(await isCurrent(WRITER_STATUS.LEFT), false);
    assert.equal(await isCurrent(WRITER_STATUS.REMOVED), false);
    assert.equal(await isCurrent(null), false);
  });

  test('a server admin, the creator and the story admin role are all story admins', async () => {
    assert.equal((await read(person())).isStoryAdmin, false);
    assert.equal((await read(person({ manageServer: true }))).isStoryAdmin, true);
    assert.equal((await read(person(), { creator: '102' })).isStoryAdmin, true);
  });

  test('whose entry it is, and who deleted it', async () => {
    const own = await read(person(), { deletedBy: '102' });
    assert.equal(own.isAuthor, true);
    assert.equal(own.deletedBySelf, true);
    const other = await read(person(), { author: '101', deletedBy: '101' });
    assert.equal(other.isAuthor, false);
    assert.equal(other.deletedBySelf, false);
    // Deleted before migration 033 recorded who did it.
    assert.equal((await read(person())).deletedBySelf, false);
  });
});

describe('actionForClick', () => {
  test('the ids that share a prefix', () => {
    assert.equal(actionForClick('story_edit_restore_55'), A.RESTORE_VERSION);
    assert.equal(actionForClick('story_edit_restore_confirm_55'), A.RESTORE_VERSION);
    assert.equal(actionForClick('story_edit_restore_cancel'), A.HISTORY);
    assert.equal(actionForClick('story_edit_delete_confirm_5'), A.DELETE);
    assert.equal(actionForClick('story_edit_delete_cancel'), A.VIEW);
    assert.equal(actionForClick('story_edit_next'), A.VIEW);
    assert.equal(actionForClick('story_edit_next_entry_5'), A.NEXT_ENTRY);
  });
  test('leaving the panel is always allowed', () => {
    assert.equal(actionForClick('story_edit_backlist'), null);
    assert.equal(actionForClick('story_edit_back'), null);
  });
});
