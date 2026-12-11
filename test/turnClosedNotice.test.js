import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeFakeConnection } from './_fakeConnection.js';
import { notifyTurnClosed } from '../story/_writerNotice.js';

function fakes() {
  const dmSent = [];
  const guild = { id: '99', name: 'Test Guild', channels: { fetch: async () => ({ send: async () => {} }) } };
  const client = { users: { fetch: async () => ({ send: async (msg) => dmSent.push(msg) }) } };
  return { guild, client, dmSent };
}

const writerRow = [{ notification_prefs: 'dm', title: 'The Long Road', rating: 'T', guild_id: '99' }];
const cfgRows = [
  { config_key: 'txtTurnClosed', config_value: 'Your turn in [story_title] has been closed.', guild_id: 1 },
  { config_key: 'txtTurnClosedUnsavedContent', config_value: '[Click here]([turn_thread_link]) by [delete_time].', guild_id: 1 },
];

describe('notifyTurnClosed', () => {
  test('a thread kept for a draft adds the link and delete time', async () => {
    const { guild, client, dmSent } = fakes();
    const deleteAt = new Date(Date.UTC(2026, 11, 12, 15));
    const conn = makeFakeConnection([writerRow, cfgRows]);
    await notifyTurnClosed(conn, guild, client, 3, '555', '777', deleteAt);
    assert.equal(dmSent.length, 1);
    assert.equal(dmSent[0], `Your turn in The Long Road has been closed. [Click here](https://discord.com/channels/99/777) by <t:${Math.floor(deleteAt.getTime() / 1000)}:R>.`);
  });

  test('no kept thread sends the first line only', async () => {
    const { guild, client, dmSent } = fakes();
    const conn = makeFakeConnection([writerRow, cfgRows]);
    await notifyTurnClosed(conn, guild, client, 3, '555', null, null);
    assert.deepEqual(dmSent, ['Your turn in The Long Road has been closed.']);
  });

  test('the writer closing their own turn gets no notice', async () => {
    const { guild, client, dmSent } = fakes();
    const conn = makeFakeConnection([]);
    await notifyTurnClosed(conn, guild, client, 3, '555', null, null, { actorId: '555' });
    assert.equal(dmSent.length, 0);
    assert.equal(conn.calls.length, 0);
  });
});
