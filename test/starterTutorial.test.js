// Guided starter story (3.16.1): the tutorial's state and how the pen moves while it runs.
// See docs/plans/PLAN-guided-starter-story.md.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { strangerStage, readStarterTutorial, pickTutorialWriter } from '../story/_starterTutorial.js';
import { PickNextWriter } from '../story/_turn.js';
import { buildSignUpSheet, threadUrl } from '../story/_strangerTurn.js';
import { checkIsCreator } from '../utilities.js';
import { WRITER_STATUS } from '../constants.js';
import { makeFakeConnection } from './_fakeConnection.js';

const STRANGER = { story_writer_id: 10, discord_user_id: '999', discord_display_name: 'The Hooded Stranger', sw_status: WRITER_STATUS.ACTIVE };
const ADMIN = { story_writer_id: 11, discord_user_id: '123', discord_display_name: 'Ana', sw_status: WRITER_STATUS.ACTIVE };

describe('strangerStage', () => {
  test('admin has written nothing: the stranger only hands the pen back', () => {
    assert.equal(strangerStage(1, 0), 'pass');
  });
  test('admin wrote Turn 2: the stranger takes Turn 3', () => {
    assert.equal(strangerStage(1, 1), 'turn3');
  });
  test('after Turn 4, finalized or passed: the stranger takes Turn 5', () => {
    assert.equal(strangerStage(2, 2), 'turn5');
    assert.equal(strangerStage(2, 1), 'turn5');
  });
  test('after Turn 5 the tutorial is done', () => {
    assert.equal(strangerStage(3, 2), 'done');
  });
});

describe('readStarterTutorial', () => {
  test('reads the stranger and the admin as the first two writers', async () => {
    const conn = makeFakeConnection([[STRANGER, ADMIN]]);
    const t = await readStarterTutorial(conn, 5);
    assert.equal(t.strangerWriterId, 10);
    assert.equal(t.adminWriterId, 11);
    assert.equal(t.adminName, 'Ana');
    assert.equal(t.adminActive, true);
  });
  test('null once the stranger has left', async () => {
    const conn = makeFakeConnection([[{ ...STRANGER, sw_status: WRITER_STATUS.LEFT }, ADMIN]]);
    assert.equal(await readStarterTutorial(conn, 5), null);
  });
});

describe('pickTutorialWriter', () => {
  const tutorial = { strangerWriterId: 10, adminWriterId: 11, adminActive: true, adminName: 'Ana', adminUserId: '123' };

  test('after the stranger, the admin, with the stranger pinned as Next Writer', async () => {
    const conn = makeFakeConnection([[{ story_writer_id: 10 }], { affectedRows: 1 }]);
    assert.equal(await pickTutorialWriter(conn, 5, tutorial), 11);
    assert.match(conn.calls[1].sql, /SET next_writer_id = \?/);
    assert.deepEqual(conn.calls[1].params, [10, 5]);
  });
  test('after the admin (or anyone who joined), the stranger, and the pin is cleared', async () => {
    const conn = makeFakeConnection([[{ story_writer_id: 42 }], { affectedRows: 1 }]);
    assert.equal(await pickTutorialWriter(conn, 5, tutorial), 10);
    assert.match(conn.calls[1].sql, /next_writer_id = NULL/);
  });
  test('admin has left: the stranger leaves too and the normal pick takes over', async () => {
    const conn = makeFakeConnection([{ affectedRows: 1 }, { affectedRows: 1 }]);
    assert.equal(await pickTutorialWriter(conn, 5, { ...tutorial, adminActive: false }), undefined);
    assert.deepEqual(conn.calls[0].params, [WRITER_STATUS.LEFT, 10]);
  });
});

describe('PickNextWriter during the tutorial', () => {
  test('a starter story with the stranger still in it ignores the pin and goes stranger -> admin', async () => {
    const conn = makeFakeConnection([
      [{ next_writer_id: 10, is_starter: 1 }],
      [STRANGER, ADMIN],
      [{ story_writer_id: 10 }],
      { affectedRows: 1 },
    ]);
    assert.equal(await PickNextWriter(conn, 5), 11);
    assert.deepEqual(conn.calls[0].params, [5, 5]);
  });
  test('a starter story after the stranger left picks the normal way', async () => {
    const conn = makeFakeConnection([
      [{ next_writer_id: 77, next_writer_status: 1, is_starter: 1 }],
      [{ ...STRANGER, sw_status: WRITER_STATUS.LEFT }, ADMIN],
      { affectedRows: 1 },
    ]);
    assert.equal(await PickNextWriter(conn, 5), 77);
  });
});

describe('checkIsCreator skips the bot', () => {
  test('passes a bot id to exclude and breaks joined_at ties by story_writer_id', async () => {
    const conn = makeFakeConnection([[{ discord_user_id: '123' }]]);
    assert.equal(await checkIsCreator(conn, 5, '123'), true);
    assert.match(conn.calls[0].sql, /discord_user_id <> \?/);
    assert.match(conn.calls[0].sql, /story_writer_id ASC/);
    assert.equal(conn.calls[0].params.length, 3);
  });
});

describe('sign-up sheet', () => {
  test('fills the turns, names and the Next Writer label', () => {
    const cfg = {
      txtStarterStorySignUpSheet: 'Turn [stranger_turn]: [stranger_name]\nTurn [admin_turn]: ⭐ [admin_name] (active)\n[next_writer_label]: [stranger_name]',
      lblStatusNextWriter: 'Next Writer',
    };
    assert.equal(
      buildSignUpSheet(cfg, { strangerName: 'The Hooded Stranger', adminName: 'Ana', strangerTurn: 3, adminTurn: 4 }),
      'Turn 3: The Hooded Stranger\nTurn 4: ⭐ Ana (active)\nNext Writer: The Hooded Stranger'
    );
  });
  test('thread links', () => {
    assert.equal(threadUrl('1', '2'), 'https://discord.com/channels/1/2');
  });
});
