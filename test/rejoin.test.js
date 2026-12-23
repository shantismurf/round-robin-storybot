import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { StoryJoin } from '../storybot.js';
import { addReopenerIfEmpty } from '../story/_managePauseResume.js';
import { departWriter } from '../story/_turn.js';
import { joinRefusalMessage } from '../story/_metadata.js';
import { WRITER_STATUS, STORY_STATUS } from '../constants.js';

const { LEFT, ACTIVE, PAUSED, REMOVED } = WRITER_STATUS;

// Answers by matching the SQL, since these functions run several queries whose order isn't the point.
function makeConnection(answers) {
  const calls = [];
  return {
    calls,
    async execute(sql, params) {
      calls.push({ sql, params });
      const hit = answers.find(([pattern]) => pattern.test(sql));
      return [hit ? hit[1] : []];
    },
  };
}

const interaction = {
  user: { id: '555', username: 'ana', displayName: 'Ana' },
  member: { displayName: 'Ana' },
  guild: { id: '99', name: 'Test Guild', channels: { fetch: async () => null } },
};

const joinAnswers = (row, affectedRows = 1) => [
  [/SELECT story_writer_id, sw_status FROM story_writer/, row ? [row] : []],
  [/MAX\(writer_order\)/, [{ next_order: 4 }]],
  [/^UPDATE story_writer/, { affectedRows }],
  [/^INSERT INTO story_writer/, { insertId: 77 }],
  [/FROM story WHERE story_id/, [{ story_status: STORY_STATUS.ACTIVE }]],
  [/AS is_starter/, [{ is_starter: null }]],
  [/config/, [{ config_value: 'text' }]],
];
const input = { penName: 'Ana P', writerTurnPrivacy: 1, notificationPrefs: 'mention' };
const writes = conn => conn.calls.filter(c => /^(INSERT INTO|UPDATE) story_writer/.test(c.sql));

describe('joinRefusalMessage', () => {
  const joined = "You've already joined this story!{?[paused] If you want to resume your participation, use `/mystory manage`?}";
  const ask = status => joinRefusalMessage({ execute: async (sql, params) => [[{ config_value: params.includes('txtJoinRemoved') ? 'removed' : joined }]] }, status, 1);

  test('only a writer who left may rejoin', async () => {
    assert.equal(await ask(LEFT), null);
    assert.equal(await ask(REMOVED), 'removed');
    assert.equal(await ask(ACTIVE), "You've already joined this story!");
  });

  test('a paused writer is also told how to resume', async () => {
    assert.equal(await ask(PAUSED), "You've already joined this story! If you want to resume your participation, use `/mystory manage`");
  });
});

describe('StoryJoin with an existing row', () => {
  test('a new writer is inserted at the end of the order', async () => {
    const conn = makeConnection(joinAnswers(null));
    const result = await StoryJoin(conn, interaction, input, 1);
    assert.equal(result.storyWriterId, 77);
    assert.match(writes(conn)[0].sql, /^INSERT/);
    assert.equal(writes(conn)[0].params.at(-1), 4);
  });

  test('a writer who left gets the same row back, with a new join date and the form settings', async () => {
    const conn = makeConnection(joinAnswers({ story_writer_id: 55, sw_status: LEFT }));
    const result = await StoryJoin(conn, interaction, input, 1);
    assert.equal(result.success, true);
    assert.equal(result.storyWriterId, 55);
    const [update] = writes(conn);
    assert.match(update.sql, /joined_at = NOW\(\), left_at = NULL/);
    assert.deepEqual(update.params, [ACTIVE, 'Ana', 'Ana P', 1, 'mention', 4, 55, LEFT]);
  });

  test('a second click that finds the row already restored is refused', async () => {
    const conn = makeConnection(joinAnswers({ story_writer_id: 55, sw_status: LEFT }, 0));
    assert.equal((await StoryJoin(conn, interaction, input, 1)).success, false);
  });

  for (const status of [ACTIVE, PAUSED, REMOVED]) {
    test(`status ${status} is refused without writing`, async () => {
      const conn = makeConnection(joinAnswers({ story_writer_id: 55, sw_status: status }));
      assert.equal((await StoryJoin(conn, interaction, input, 1)).success, false);
      assert.equal(writes(conn).length, 0);
    });
  }
});

describe('addReopenerIfEmpty', () => {
  const roster = rows => [[/SELECT discord_user_id, sw_status/, rows]];

  test('does nothing while someone is active', async () => {
    const conn = makeConnection(roster([{ discord_user_id: '1', sw_status: ACTIVE }]));
    assert.equal(await addReopenerIfEmpty(conn, interaction, 1), null);
    assert.equal(conn.calls.length, 1);
  });

  test('adds someone new with the join form defaults', async () => {
    const conn = makeConnection([...roster([{ discord_user_id: '1', sw_status: LEFT }]), ...joinAnswers(null)]);
    assert.equal(await addReopenerIfEmpty(conn, interaction, 1), 77);
    assert.deepEqual(writes(conn)[0].params, [1, '555', 'Ana', 'Ana', 0, 'dm', 4]);
  });

  for (const status of [LEFT, PAUSED, REMOVED]) {
    test(`restores an old row with status ${status} and keeps its settings`, async () => {
      const own = { discord_user_id: '555', sw_status: status, pen_name: 'Old Pen', turn_privacy: 1, notification_prefs: 'mention' };
      const conn = makeConnection([...roster([own]), ...joinAnswers({ story_writer_id: 55, sw_status: status })]);
      assert.equal(await addReopenerIfEmpty(conn, interaction, 1), 55);
      assert.deepEqual(writes(conn)[0].params, [ACTIVE, 'Ana', 'Old Pen', 1, 'mention', 4, 55, status]);
      assert.ok(conn.calls.some(c => /next_writer_id = NULL/.test(c.sql)));
    });
  }
});

describe('departWriter status', () => {
  for (const [label, options, expected] of [['leaving', {}, LEFT], ['removal', { departedStatus: REMOVED }, REMOVED]]) {
    test(`${label} sets status ${expected}`, async () => {
      const conn = makeConnection([[/COUNT\(\*\)/, [{ count: 2 }]]]);
      await departWriter(conn, { guild: interaction.guild, user: interaction.user }, 1, 55, '555', options);
      assert.deepEqual(writes(conn)[0].params, [expected, 55]);
    });
  }
});
