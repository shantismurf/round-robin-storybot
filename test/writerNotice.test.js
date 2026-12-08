import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeFakeConnection } from './_fakeConnection.js';
import { notifyTurnWriter } from '../story/_writerNotice.js';
import { replaceTemplateVariables } from '../utilities.js';

// A fake guild whose feed channel records what was sent to it, and a fake client whose user
// either accepts a DM or throws like a writer with DMs closed.
function fakes({ dmFails = false } = {}) {
  const feedSent = [];
  const dmSent = [];
  const fetchedChannels = [];
  const guild = {
    name: 'Test Guild',
    channels: {
      async fetch(id) {
        fetchedChannels.push(id);
        return { send: async (msg) => feedSent.push(msg) };
      },
    },
  };
  const client = {
    users: {
      async fetch() {
        return {
          send: async (msg) => {
            if (dmFails) throw new Error('Cannot send messages to this user');
            dmSent.push(msg);
          },
        };
      },
    },
  };
  return { guild, client, feedSent, dmSent, fetchedChannels };
}

test('notifyTurnWriter: DM preference sends a DM and touches no feed or DB', async () => {
  const f = fakes();
  const conn = makeFakeConnection([]);
  await notifyTurnWriter(conn, f.guild, f.client, '42', { discord_user_id: '7', notification_prefs: 'dm', rating: 'G' }, 'hello');
  assert.deepEqual(f.dmSent, ['hello']);
  assert.deepEqual(f.feedSent, []);
  assert.equal(conn.calls.length, 0);
});

test('notifyTurnWriter: mention preference posts a mention in the main feed', async () => {
  const f = fakes();
  const conn = makeFakeConnection([[{ config_value: 'feed-main' }]]);
  await notifyTurnWriter(conn, f.guild, f.client, '42', { discord_user_id: '7', notification_prefs: 'mention', rating: 'G' }, 'hello');
  assert.deepEqual(f.feedSent, ['<@7> hello']);
  assert.deepEqual(f.fetchedChannels, ['feed-main']);
  assert.deepEqual(f.dmSent, []);
});

test('notifyTurnWriter: failed DM falls back to a mention in the restricted feed for an M story', async () => {
  const f = fakes({ dmFails: true });
  const conn = makeFakeConnection([[{ config_value: 'feed-main' }], [{ config_value: 'feed-restricted' }]]);
  await notifyTurnWriter(conn, f.guild, f.client, '42', { discord_user_id: '7', notification_prefs: 'dm', rating: 'M' }, 'hello');
  assert.deepEqual(f.feedSent, ['<@7> hello']);
  assert.deepEqual(f.fetchedChannels, ['feed-restricted']);
});

// The resume line carries the quick mode instruction in an optional block that applyResumeActions
// fills only for quick mode, by passing story_id. Read the shipped wording from the config file so
// a later edit that breaks the block (a stray ? inside it, a renamed token) fails here.
const configTurn = readFileSync(new URL('../db/config_files/config_turn.sql', import.meta.url), 'utf8');
const resumedLine = configTurn.split('\n').find(l => l.startsWith("('txtStoryThreadResumed'"));
const txtStoryThreadResumed = resumedLine.split("', '")[1].replace(/''/g, "'");

test('txtStoryThreadResumed: quick mode keeps the /story write instruction', () => {
  const out = replaceTemplateVariables(txtStoryThreadResumed, { writer_name: 'Ana', turn_end_time: 'T', story_id: '12' });
  assert.match(out, /Ana's turn has restarted and ends T\./);
  assert.match(out, /`\/story write 12`/);
  assert.doesNotMatch(out, /\{\?|\?\}/);
});

test('txtStoryThreadResumed: slow mode drops the end time and the instruction', () => {
  const out = replaceTemplateVariables(txtStoryThreadResumed, { writer_name: 'Ana' });
  assert.match(out, /Ana's turn has restarted\. *$/);
  assert.doesNotMatch(out, /ends|story write|\{\?|\?\}|\[/);
});

test('txtStoryThreadResumed: other modes drop the instruction entirely', () => {
  const out = replaceTemplateVariables(txtStoryThreadResumed, { writer_name: 'Ana', turn_end_time: 'T' });
  assert.match(out, /Ana's turn has restarted and ends T\./);
  assert.doesNotMatch(out, /story write|\{\?|\?\}|\[/);
});
