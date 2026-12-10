import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  parsePromptPost, extractPrompts, authorFromDescription, titleCase, cleanTitle,
  insertNewFffPrompts, parseApprovalId, FFF_DEFAULT_AUTHOR,
} from '../story/_fffFetch.js';
import { makeFakeConnection } from './_fakeConnection.js';

const post = (over = {}) => ({
  post_url: 'https://flashfictionfridayofficial.tumblr.com/post/1/x',
  tags: [],
  content: [],
  ...over,
});

describe('parsePromptPost', () => {
  test('bracket alt text gives number and title', () => {
    const p = parsePromptPost(post({
      content: [
        { text: "✨ And now, this week's prompt!" },
        { alt_text: '[ID: #FFF 382: This Is Normal]' },
        { text: 'This prompt has been brought to you by @imakewordsandpics, thank you very much!' },
      ],
    }));
    assert.equal(p.number, '382');
    assert.equal(p.title, 'This Is Normal');
    assert.equal(authorFromDescription(p.description), '@imakewordsandpics');
  });

  test('banner text without brackets is title-cased, apostrophes left alone', () => {
    const p = parsePromptPost(post({ content: [{ text: 'New prompt!' }, { alt_text: "FFF279 you're warm hands, white letters" }] }));
    assert.equal(p.number, '279');
    assert.equal(p.title, "You're Warm Hands");
  });

  test('number and title from tags when the post has the writing prompt tag', () => {
    const p = parsePromptPost(post({ tags: ['fff', 'fff 300', 'writing prompt', 'deep end'] }));
    assert.equal(p.number, '300');
    assert.equal(p.title, 'Deep End');
  });

  test("a writer's own story tagged fff 300 is not a prompt", () => {
    assert.equal(parsePromptPost(post({ tags: ['fff 300', 'my writing'], content: [{ text: 'She ran.' }] })), null);
  });

  test('reblogs are skipped', () => {
    assert.equal(parsePromptPost(post({ reblogged_from_name: 'someone', content: [{ text: 'New prompt!' }] })), null);
    assert.equal(parsePromptPost(post({ trail: [{}], content: [{ text: 'New prompt!' }] })), null);
  });

  test('stray brackets and quotes are cleaned off a title', () => {
    assert.equal(cleanTitle('Golden Decay ]'), 'Golden Decay');
    assert.equal(cleanTitle('"Barbed Wire"'), 'Barbed Wire');
    assert.equal(titleCase('one two'), 'One Two');
  });
});

describe('authorFromDescription', () => {
  test('anonymous, mods and the default', () => {
    assert.equal(authorFromDescription('This prompt came from an anon! Thanks'), 'Anonymous');
    assert.equal(authorFromDescription('A prompt from one of our mods. Enjoy'), 'Collective Mod');
    assert.equal(authorFromDescription('Write about the sea. Go!'), FFF_DEFAULT_AUTHOR);
  });
});

describe('extractPrompts', () => {
  test('one entry per number, the longer description wins, numberless prompts dropped', () => {
    const { prompts, promptPosts } = extractPrompts([
      post({ content: [{ text: 'New prompt!' }, { alt_text: '[#FFF 10 Short]' }, { text: 'a' }] }),
      post({ content: [{ text: 'New prompt!' }, { alt_text: '[#FFF 10 Long]' }, { text: 'a much longer description' }] }),
      post({ content: [{ text: 'New prompt!' }, { text: 'no number here' }] }),
      post({ content: [{ text: 'just chatting' }] }),
    ]);
    assert.equal(promptPosts, 3);
    assert.deepEqual(prompts.map(p => [p.number, p.prompt_text]), [['10', 'Long']]);
  });
});

describe('insertNewFffPrompts', () => {
  test('only numbers not in the table are added, hidden, with kind from word count', async () => {
    const conn = makeFakeConnection([
      [{ source_number: 384 }],
      { affectedRows: 1, insertId: 900 },
    ]);
    const added = await insertNewFffPrompts(conn, [
      { number: 385, prompt_text: 'Pinprick', author: '@a', url: 'u385' },
      { number: 384, prompt_text: 'Old One', author: '@b', url: 'u384' },
    ]);
    assert.equal(conn.calls.length, 2);
    assert.match(conn.calls[1].sql, /VALUES \('fff', \?, \?, \?, \?, \?, 1\)/);
    assert.deepEqual(conn.calls[1].params, ['short', 385, 'Pinprick', '@a', 'u385']);
    assert.deepEqual(added.map(r => [r.prompt_id, r.source_number]), [[900, 385]]);
  });

  test('nothing found means no queries', async () => {
    const conn = makeFakeConnection([]);
    assert.deepEqual(await insertNewFffPrompts(conn, []), []);
  });
});

describe('approval buttons', () => {
  test('custom ids parse back to action and prompt id', () => {
    assert.deepEqual(parseApprovalId('prompt_fff_approve_12'), { action: 'approve', promptId: 12 });
    assert.deepEqual(parseApprovalId('prompt_fff_reject_7'), { action: 'reject', promptId: 7 });
    assert.equal(parseApprovalId('prompt_again_long_1'), null);
  });
});

describe('readPostsUntilKnown', async () => {
  const { readPostsUntilKnown } = await import('../story/_fffFetch.js');
  const reblogs = n => Array.from({ length: n }, () => post({ reblogged_from_name: 'writer', content: [{ text: 'New prompt!' }] }));
  const promptPost = num => post({ content: [{ text: 'New prompt!' }, { alt_text: `[#FFF ${num} Title]` }] });

  test('pages past a page of reblogs and stops at the first known prompt', async () => {
    const pages = [reblogs(20), [promptPost(385), ...reblogs(18), promptPost(384)], reblogs(20)];
    const offsets = [];
    const result = await readPostsUntilKnown(async offset => { offsets.push(offset); return pages[offset / 20]; }, 384);
    assert.deepEqual(offsets, [0, 20]);
    assert.equal(result.reachedKnown, true);
    assert.equal(result.posts.length, 40);
  });

  test('stops at the page cap, and when the blog runs out', async () => {
    let calls = 0;
    const capped = await readPostsUntilKnown(async () => { calls++; return reblogs(20); }, 384, 3);
    assert.equal(calls, 3);
    assert.equal(capped.reachedKnown, false);
    const short = await readPostsUntilKnown(async () => reblogs(5), 384);
    assert.equal(short.pages, 1);
  });
});

describe('FFF special numbers', async () => {
  const { fffNumberValue, compareFffNumbers } = await import('../story/_fffFetch.js');

  test('specials are read whole from the bracket and the banner', () => {
    assert.equal(parsePromptPost(post({ content: [{ text: 'New prompt!' }, { alt_text: '[#FFF100.3 Stay With Me]' }] })).number, '100.3');
    assert.equal(parsePromptPost(post({ content: [{ text: 'New prompt!' }, { alt_text: '[#FFF 50(2): Unusual Concoction]' }] })).number, '50(2)');
  });

  test('ordering and the whole-number part', () => {
    assert.equal(fffNumberValue('50(1)'), 50);
    assert.equal(fffNumberValue('100.3'), 100);
    assert.deepEqual(['101', '100.5', '50(2)', '50', '100.1', '51'].sort(compareFffNumbers), ['50', '50(2)', '51', '100.1', '100.5', '101']);
  });

  test('a special is new even when its whole number is already stored', async () => {
    const conn = makeFakeConnection([
      [{ source_number: '400' }],
      { affectedRows: 1, insertId: 901 },
    ]);
    const added = await insertNewFffPrompts(conn, [
      { number: '400(1)', prompt_text: 'Encore', author: '@a', url: 'u' },
      { number: '400', prompt_text: 'Old One', author: '@b', url: 'u' },
    ]);
    assert.deepEqual(added.map(r => r.source_number), ['400(1)']);
  });
});
