import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPauseActions, applyResumeActions, handleReopenStory } from '../story/_managePauseResume.js';
import { STORY_MODE, STORY_STATUS, WRITER_STATUS } from '../constants.js';

// Behaves like a Discord thread: every edit except unarchiving is refused while archived.
function fakeThread(id, { archived, locked = false }) {
  const calls = [];
  const edit = (name, apply) => async (value) => {
    if (thread.archived && name !== 'setArchived') throw new Error('DiscordAPIError[50083]: Thread is archived');
    calls.push(name);
    apply(value);
  };
  const welcome = { id: 'welcome', edit: edit('editWelcome', () => {}) };
  const thread = {
    id, archived, locked, name: 'old', calls, sent: [],
    setArchived: edit('setArchived', v => { thread.archived = v; }),
    setName: edit('setName', v => { thread.name = v; }),
    setLocked: edit('setLocked', v => { thread.locked = v; }),
    send: async (msg) => { thread.sent.push(msg); return welcome; },
    messages: { fetch: async () => welcome },
  };
  return thread;
}

const TURN = {
  turn_id: 5, thread_id: 'turn-thread', welcome_message_id: 'welcome', story_writer_id: 1, story_id: 9,
  discord_user_id: '7', discord_display_name: 'Ana', notification_prefs: 'dm', mode: STORY_MODE.NORMAL,
  turn_length_hours: 24, story_thread_id: 'story-thread', restricted_thread_id: null, title: 'Tale',
  guild_id: '42', guild_story_id: 3, rating: 'G', turn_number: 2,
};

// Answers by query text, since these functions issue some config reads in parallel. A config key
// comes back as its own name, except the two titles.
function fakeConnection({ turns = [TURN] } = {}) {
  const titles = {
    txtTurnThreadTitle: 'Turn [storyTurnNumber]{? ([status])?}',
    txtStoryThreadTitle: '[inputStoryTitle] [story_status]',
  };
  return {
    async execute(sql, params) {
      if (/FROM config/.test(sql)) return [params.filter(p => /^[a-z]+[A-Z]/.test(String(p))).map(k => ({ config_key: k, config_value: titles[k] ?? k, guild_id: 1 }))];
      if (/AS turn_number/.test(sql)) return [[{ turn_number: 2 }]];
      if (/^\s*(UPDATE|INSERT|DELETE)/.test(sql)) return [{ affectedRows: 1, insertId: 1 }];
      if (/SELECT discord_user_id, sw_status/.test(sql)) return [[{ discord_user_id: '7', sw_status: WRITER_STATUS.ACTIVE }]];
      if (/FROM turn t/.test(sql)) return [turns];
      if (/SELECT story_thread_id, restricted_thread_id/.test(sql)) return [[TURN]];
      return [[]];
    },
  };
}

function setup({ archived, locked = false }) {
  const threads = {
    'story-thread': fakeThread('story-thread', { archived }),
    'turn-thread': fakeThread('turn-thread', { archived, locked }),
  };
  const guild = { id: '42', name: 'Test Guild', channels: { fetch: async (id) => threads[id] ?? null } };
  const client = { users: { fetch: async () => ({ send: async () => {} }) } };
  const interaction = { guild, client, user: { id: '7', username: 'ana' }, deferred: true };
  const state = { storyId: 9, guildId: '42', guildStoryId: 3, title: 'Tale', rating: 'G', cfg: {}, targetStatus: STORY_STATUS.PAUSED };
  return { story: threads['story-thread'], turn: threads['turn-thread'], interaction, state };
}

test('pause: archived threads are woken, renamed, and the turn thread is locked', async () => {
  const { story, turn, interaction, state } = setup({ archived: true });
  await applyPauseActions(fakeConnection(), interaction, state);
  assert.equal(turn.name, 'Turn 2 (txtPaused)');
  assert.equal(turn.locked, true);
  assert.equal(story.name, 'Tale txtPaused');
});

test('resume: archived threads are woken, the turn thread is unlocked, told, and its welcome post edited', async () => {
  const { story, turn, interaction, state } = setup({ archived: true, locked: true });
  await applyResumeActions(fakeConnection(), interaction, state);
  assert.equal(turn.name, 'Turn 2');
  assert.equal(turn.locked, false);
  assert.deepEqual(turn.sent, ['txtTurnThreadResumed']);
  assert.ok(turn.calls.includes('editWelcome'));
  assert.equal(story.name, 'Tale txtActive');
});

test('resume: a thread that is not archived gets no unarchive call', async () => {
  const { story, turn, interaction, state } = setup({ archived: false, locked: true });
  await applyResumeActions(fakeConnection(), interaction, state);
  assert.equal(turn.locked, false);
  assert.ok(![...story.calls, ...turn.calls].includes('setArchived'));
});

test('reopen: an archived story thread is woken and renamed', async () => {
  const { story, interaction, state } = setup({ archived: true });
  await handleReopenStory(fakeConnection({ turns: [] }), interaction, state);
  assert.equal(story.name, 'Tale txtActive');
  // First rename comes straight after the wake, not from the status refresh later on
  assert.deepEqual(story.calls.slice(0, 2), ['setArchived', 'setName']);
});
