import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { handleCatchUp } from '../commands/_myStoryList.js';

const CONFIG = {
  txtCatchupIntro: '[turn_count] since',
  txtCatchupIntroMidTurn: '[turn_count] so far, mid-turn',
  txtCatchupIntroNoTurns: '[turn_count] so far',
  txtCatchupNavHeader: 'Page [page]/[total]',
  txtCatchupTurnHeader: 'Turn [turn_number] [writer_name]',
  btnPrev: 'Prev',
  btnNext: 'Next',
};
const LONG = Array.from({ length: 6 }, () => 'x'.repeat(1000)).join('\n\n');

// Answers by query rather than by queue order, since config and story lookups are cached/varied.
function connectionFor({ lastTurn, entries, activeWriter }) {
  return {
    async execute(sql, params) {
      if (/FROM config/i.test(sql)) {
        return [Object.entries(CONFIG).filter(([k]) => params.flat().includes(k))
          .map(([config_key, config_value]) => ({ config_key, config_value, guild_id: 1 }))];
      }
      if (/ORDER BY t\.started_at DESC LIMIT 1/.test(sql)) return [lastTurn ? [lastTurn] : []];
      if (/t\.turn_ends_at/.test(sql)) return [activeWriter ? [{ story_id: 7, discord_user_id: activeWriter, turn_ends_at: null }] : []];
      if (/se\.content/.test(sql)) return [entries];
      return [[{ story_id: 7, title: 'Tale' }]];
    },
  };
}

async function runCatchUp(data) {
  let reply;
  await handleCatchUp(connectionFor(data), {
    user: { id: 'u1', username: 'ana' },
    guild: { id: 'g1', name: 'Guild' },
    options: { getString: () => '1' },
    deferReply: async () => {},
    editReply: async r => { reply = r; },
  });
  return reply;
}

const entry = (n, content = 'short') => ({ turn_id: 100 + n, turn_number: n, content, discord_display_name: `W${n}` });

describe('handleCatchUp turn count', () => {
  test('one long turn is one turn, however many pages it takes', async () => {
    const reply = await runCatchUp({ entries: [entry(1, LONG)] });
    assert.equal(reply.content, '1 so far\nPage 1/2');
  });

  test('a reader partway through their first turn gets the mid-turn wording', async () => {
    const reply = await runCatchUp({ entries: [entry(1)], activeWriter: 'u1' });
    assert.equal(reply.content, '1 so far, mid-turn');
  });

  test("a reader waiting on someone else's turn gets the no-turn wording", async () => {
    const reply = await runCatchUp({ entries: [entry(1)], activeWriter: 'u2' });
    assert.equal(reply.content, '1 so far');
  });

  test("the reader's own last turn is shown but not counted as since their last turn", async () => {
    const reply = await runCatchUp({
      lastTurn: { turn_id: 101, started_at: new Date() },
      entries: [entry(1), entry(2, LONG), entry(3)],
    });
    assert.equal(reply.content, '2 since\nPage 1/4');
  });

  test('nothing new since the reader\'s last turn counts zero', async () => {
    const reply = await runCatchUp({
      lastTurn: { turn_id: 101, started_at: new Date() },
      entries: [entry(1)],
    });
    assert.equal(reply.content, '0 since');
  });
});
