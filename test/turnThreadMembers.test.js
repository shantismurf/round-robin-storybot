// Turn thread members: the writer always, every active writer when the thread is public.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { turnThreadMemberIds } from '../story/_turnThread.js';
import { makeFakeConnection } from './_fakeConnection.js';

describe('turnThreadMemberIds', () => {
  const writer = { discord_user_id: '123', story_id: 5 };
  test('private thread: only the writer', async () => {
    const conn = makeFakeConnection([]);
    assert.deepEqual(await turnThreadMemberIds(conn, writer, true, '999'), ['123']);
    assert.equal(conn.calls.length, 0);
  });
  test('public thread: the writer first, then every other active writer, never the bot', async () => {
    const conn = makeFakeConnection([[{ discord_user_id: '999' }, { discord_user_id: '123' }, { discord_user_id: '456' }]]);
    assert.deepEqual(await turnThreadMemberIds(conn, writer, false, '999'), ['123', '456']);
  });
});
