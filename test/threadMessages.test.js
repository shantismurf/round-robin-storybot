import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Collection } from 'discord.js';
import { fetchWriterMessages, hasWriterMessages } from '../story/_threadMessages.js';

// A thread that answers like Discord: newest first, 100 at most, only messages older than `before`.
function fakeThread(authors, { failOnCall } = {}) {
  const all = authors.map((author, i) => ({
    id: String(1000 + i), author: { id: author, bot: author === 'bot' }, createdTimestamp: i, content: `post ${i}`,
  })).reverse();
  const calls = [];
  return {
    id: 'thread1',
    calls,
    messages: {
      async fetch({ limit = 50, before }) {
        calls.push({ limit, before });
        if (calls.length === failOnCall) throw new Error('Discord unavailable');
        assert.ok(limit <= 100, 'Discord rejects a limit over 100');
        const older = before ? all.filter(m => Number(m.id) < Number(before)) : all;
        return new Collection(older.slice(0, limit).map(m => [m.id, m]));
      },
    },
  };
}

test('fetchWriterMessages reads past 100 messages and returns them oldest first', async () => {
  const thread = fakeThread(Array(250).fill('w1'));
  const messages = await fetchWriterMessages(thread, 'w1');
  assert.deepEqual([...messages.values()].map(m => m.content), Array.from({ length: 250 }, (_, i) => `post ${i}`));
  assert.equal(thread.calls.length, 3);
});

test('fetchWriterMessages leaves out other people and accepts a numeric writer ID', async () => {
  const thread = fakeThread(['42', 'bot', ...Array(120).fill('bot'), '42']);
  const messages = await fetchWriterMessages(thread, 42);
  assert.deepEqual([...messages.keys()], ['1000', '1122']);
});

test('fetchWriterMessages handles an empty thread and one of exactly 100', async () => {
  assert.equal((await fetchWriterMessages(fakeThread([]), 'w1')).size, 0);
  assert.equal((await fetchWriterMessages(fakeThread(Array(100).fill('w1')), 'w1')).size, 100);
});

test('fetchWriterMessages fails outright when a later batch fails', async () => {
  const thread = fakeThread(Array(150).fill('w1'), { failOnCall: 2 });
  await assert.rejects(fetchWriterMessages(thread, 'w1'), /Discord unavailable/);
});

test('hasWriterMessages finds a draft older than the newest batch', async () => {
  assert.equal(await hasWriterMessages(fakeThread(['w1', ...Array(130).fill('other')]), 'w1'), true);
});

test('hasWriterMessages stops at the first match, and is false when there is none', async () => {
  const busy = fakeThread(Array(300).fill('w1'));
  assert.equal(await hasWriterMessages(busy, 'w1'), true);
  assert.equal(busy.calls.length, 1);
  assert.equal(await hasWriterMessages(fakeThread(Array(130).fill('bot')), 'w1'), false);
});

test('hasWriterMessages never counts bot posts, even when the writer is the bot', async () => {
  assert.equal(await hasWriterMessages(fakeThread(['bot', 'bot']), 'bot'), false);
});
