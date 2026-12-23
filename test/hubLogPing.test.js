import { test } from 'node:test';
import assert from 'node:assert/strict';
import { log, setHubLogClient } from '../utilities.js';

const USER_ID = '111222333444555666';

async function hubPost(pingUserId, options) {
  const sent = [];
  const client = { channels: { fetch: async () => ({ send: async (payload) => { sent.push(payload); } }) } };
  setHubLogClient(client, '1', pingUserId);
  log('Bot added to guild @everyone (42)', { show: true, hub: true, ...options });
  await new Promise(resolve => setImmediate(resolve));
  setHubLogClient(null, null);
  assert.equal(sent.length, 1);
  return sent[0];
}

test('ping: true mentions only the configured user', async () => {
  assert.deepEqual(await hubPost(USER_ID, { ping: true }), {
    content: `<@${USER_ID}> Bot added to guild @everyone (42)`,
    allowedMentions: { users: [USER_ID] },
  });
});

test('other hub posts carry no mention', async () => {
  assert.equal(await hubPost(USER_ID, {}), 'Bot added to guild @everyone (42)');
});

test('a missing ping user id still posts, without a mention', async () => {
  assert.equal(await hubPost('cfgHubLogPingUserId', { ping: true }), 'Bot added to guild @everyone (42)');
});
