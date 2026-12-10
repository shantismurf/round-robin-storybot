import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';

import {
  choosePrompt, historyLimit, pickPrompt, clearPromptHistory, recentPromptIds,
  buildPromptDescription, titleCaseKind, titleCasePrompt, parseTryAgainId, buildTryAgainRow, PROMPT_HISTORY_MAX,
} from '../story/_prompt.js';
import { buildPromptRows, diffPromptRows, kindFromWordCount, readPromptFiles } from '../sync-prompts.js';
import { makeFakeConnection } from './_fakeConnection.js';

const cfg = {
  txtPromptFffCredit: '-# Prompt #[number] by [author] • [view on the Flash Fiction Friday Blog](<[url]>)',
  txtPromptTypeLine: '-# Prompt Type: [type]',
  btnPromptTryAgain: "Don't like this one? Try again!",
};
const rowsOf = n => Array.from({ length: n }, (_, i) => ({ prompt_id: i + 1 }));

describe('choosePrompt / historyLimit', () => {
  test('holds back 25, or half a short pool', () => {
    assert.equal(historyLimit(300), PROMPT_HISTORY_MAX);
    assert.equal(historyLimit(10), 5);
    assert.equal(historyLimit(1), 0);
  });

  test('never repeats a recent pick while fresh ones remain', () => {
    const rows = rowsOf(4);
    for (let i = 0; i < 50; i++) {
      const pick = choosePrompt(rows, [1, 2], Math.random);
      assert.ok(![1, 2].includes(pick.prompt_id));
    }
  });

  test('only the last historyLimit picks are held back on a small pool', () => {
    const rows = rowsOf(4); // limit 2, so 1 and 2 are old enough to come back
    const pick = choosePrompt(rows, [1, 2, 3, 4], () => 0);
    assert.equal(pick.prompt_id, 1);
  });

  test('a one-prompt pool still answers', () => {
    assert.equal(choosePrompt(rowsOf(1), [1]).prompt_id, 1);
    assert.equal(choosePrompt([], []), null);
  });
});

describe('pickPrompt', () => {
  beforeEach(() => clearPromptHistory());

  test('records history per server and filter', async () => {
    const conn = makeFakeConnection([rowsOf(3)]);
    const row = await pickPrompt(conn, 'g1', 'short', () => 0);
    assert.equal(row.prompt_id, 1);
    assert.deepEqual(recentPromptIds('g1', 'short'), [1]);
    assert.deepEqual(recentPromptIds('g2', 'short'), []);
    assert.match(conn.calls[0].sql, /is_hidden = 0 AND kind = 'short'/);
  });

  test('long picks a side first and falls back to the other when it is empty', async () => {
    const conn = makeFakeConnection([[], rowsOf(2)]);
    await pickPrompt(conn, 'g1', 'long', () => 0); // 0 < 0.5 picks FFF first
    assert.match(conn.calls[0].sql, /kind = 'long' AND source = 'fff'/);
    assert.match(conn.calls[1].sql, /kind = 'long' AND source <> 'fff'/);
  });

  test('fff covers every FFF prompt, and an unknown filter means the whole library', async () => {
    const conn = makeFakeConnection([rowsOf(1), rowsOf(1)]);
    await pickPrompt(conn, 'g1', 'fff');
    await pickPrompt(conn, 'g1', 'nonsense');
    assert.match(conn.calls[0].sql, /source = 'fff'/);
    assert.match(conn.calls[1].sql, /1 = 1/);
  });

  test('an empty pool returns null and records nothing', async () => {
    const conn = makeFakeConnection([[]]);
    assert.equal(await pickPrompt(conn, 'g1', 'dialog'), null);
    assert.deepEqual(recentPromptIds('g1', 'dialog'), []);
  });
});

describe('the prompt embed', () => {
  test('FFF prompts carry their credit and link', () => {
    const text = buildPromptDescription(cfg, {
      source: 'fff', kind: 'long', source_number: 382, prompt_text: 'This Is Normal',
      author: '@imakewordsandpics', source_url: 'https://example.com/post/1',
    });
    assert.equal(text, '## This Is Normal\n-# Prompt #382 by @imakewordsandpics • [view on the Flash Fiction Friday Blog](<https://example.com/post/1>)');
  });

  test('our prompts show their type, title-cased from the kind column', () => {
    const long = buildPromptDescription(cfg, { source: 'storybot', kind: 'long', prompt_text: 'a key that fits no door' });
    assert.equal(long, '## A Key That Fits No Door\n-# Prompt Type: Long');
    const text = buildPromptDescription(cfg, { source: 'storybot', kind: 'dialog', prompt_text: '“Talk to me.”' });
    assert.equal(text, '## “Talk to me.”\n-# Prompt Type: Dialog');
    assert.equal(titleCaseKind('short'), 'Short');
  });

  test('the Try again button carries the filter and the asker, and parses back', () => {
    const row = buildTryAgainRow(cfg, 'long', '426071848342781963').toJSON();
    const id = row.components[0].custom_id;
    assert.equal(id, 'prompt_again_long_426071848342781963');
    assert.ok(id.length <= 100);
    assert.deepEqual(parseTryAgainId(id), { filter: 'long', askerId: '426071848342781963' });
    assert.equal(parseTryAgainId('prompt_again_bogus_1'), null);
    assert.equal(parseTryAgainId('prompt_fff_approve_1'), null);
  });
});

describe('titleCasePrompt', () => {
  test('little words stay lowercase except first and last', () => {
    assert.equal(titleCasePrompt('children of the night'), 'Children of the Night');
    assert.equal(titleCasePrompt('what are we fighting for'), 'What Are We Fighting For');
    assert.equal(titleCasePrompt('the last train home'), 'The Last Train Home');
  });
  test('shouting, apostrophes, hyphens and leading quotes', () => {
    assert.equal(titleCasePrompt('BY CANDLELIGHT'), 'By Candlelight');
    assert.equal(titleCasePrompt("someone else's diary"), "Someone Else's Diary");
    assert.equal(titleCasePrompt('second-hand soul'), 'Second-Hand Soul');
    assert.equal(titleCasePrompt("How Do You Use 'it'?"), "How Do You Use 'It'?");
    assert.equal(titleCasePrompt('I beg you'), 'I Beg You');
  });
});

describe('prompt sync', () => {
  test('FFF kind comes from the word count, ours from the section', () => {
    const { rows, problems } = buildPromptRows(
      [{ number: 1, prompt_text: 'Pinprick', author: '@a', url: 'u1' }, { number: 2, prompt_text: 'Found Family', author: 'The FFF Collective', url: 'u2', hidden: true }],
      { short: [{ number: 1, prompt_text: 'lantern' }], long: [{ number: 1001, prompt_text: 'the road home' }], dialog: [{ number: 2001, prompt_text: '“Hi.”' }] }
    );
    assert.deepEqual(problems, []);
    assert.deepEqual(rows.map(r => [r.source, r.kind, r.source_number, r.is_hidden]), [
      ['fff', 'short', '1', 0], ['fff', 'long', '2', 1],
      ['storybot', 'short', '1', 0], ['storybot', 'long', '1001', 0], ['storybot', 'dialog', '2001', 0],
    ]);
    assert.equal(kindFromWordCount('  two  words '), 'long');
  });

  test('FFF specials keep their number exactly as written, as text', () => {
    const { rows, problems } = buildPromptRows(
      [{ number: '50(1)', prompt_text: 'Smoke and Mirrors', author: 'x', url: 'u' }, { number: '100.3', prompt_text: 'Stay With Me', author: 'x', url: 'u' },
        { number: '7a', prompt_text: 'Bad', author: 'x', url: 'u' }, { number: 0, prompt_text: 'Zero', author: 'x', url: 'u' }],
      {}
    );
    assert.deepEqual(rows.map(r => r.source_number), ['50(1)', '100.3']);
    assert.equal(problems.length, 2);
  });

  test('bad entries are skipped and reported, not inserted', () => {
    const { rows, problems } = buildPromptRows(
      [{ number: 1, prompt_text: '' }, { prompt_text: 'x' }, { number: 3, prompt_text: 'a' }, { number: 3, prompt_text: 'b' }],
      { poems: [] }
    );
    assert.equal(rows.length, 1);
    assert.equal(problems.length, 4);
  });

  test('files win: missing rows added, changed rows updated, table-only rows left alone', () => {
    const fileRows = [
      { source: 'fff', source_number: 1, kind: 'short', prompt_text: 'Pinprick', author: '@a', source_url: 'u', is_hidden: 0 },
      { source: 'fff', source_number: 2, kind: 'long', prompt_text: 'Found Family', author: '@b', source_url: 'u', is_hidden: 0 },
    ];
    const dbRows = [
      { source: 'fff', source_number: 2, kind: 'short', prompt_text: 'Flash Fiction Friday', author: '@b', source_url: 'u', is_hidden: 0 },
      { source: 'fff', source_number: 385, kind: 'long', prompt_text: 'New One', author: null, source_url: 'u', is_hidden: 1 },
    ];
    const { missing, changed, extras } = diffPromptRows(fileRows, dbRows);
    assert.deepEqual(missing.map(r => r.source_number), [1]);
    assert.deepEqual(changed.map(c => c.row.source_number), [2]);
    assert.deepEqual(extras.map(r => r.source_number), [385]);
  });

  test('an unchanged row is not rewritten (null author matches null)', () => {
    const row = { source: 'storybot', source_number: 1, kind: 'short', prompt_text: 'lantern', author: null, source_url: null, is_hidden: 0 };
    const { missing, changed } = diffPromptRows([row], [{ ...row, is_hidden: 0 }]);
    assert.equal(missing.length + changed.length, 0);
  });

  test('the shipped prompt files parse cleanly', () => {
    const { fff, storybot } = readPromptFiles();
    const { rows, problems } = buildPromptRows(fff, storybot);
    assert.deepEqual(problems, []);
    assert.ok(rows.length > 800);
    for (const r of rows.filter(r => r.source === 'storybot' && r.kind === 'short')) {
      assert.equal(r.prompt_text.split(/\s+/).length, 1, `short prompt "${r.prompt_text}" is more than one word`);
    }
    for (const r of rows.filter(r => r.source === 'storybot' && r.kind === 'long')) {
      const n = r.prompt_text.split(/\s+/).length;
      assert.ok(n >= 2 && n <= 8, `long prompt "${r.prompt_text}" has ${n} words`);
    }
    for (const r of rows.filter(r => r.source === 'fff')) {
      assert.ok(r.author, `FFF #${r.source_number} has no author`);
      assert.match(r.source_url, /^https:\/\/flashfictionfridayofficial\.tumblr\.com\//);
    }
  });

  test('the shipped files are valid JSON with no stray keys', () => {
    const storybot = JSON.parse(fs.readFileSync('db/prompt_files/storybot.json', 'utf8'));
    assert.deepEqual(Object.keys(storybot).sort(), ['dialog', 'long', 'short']);
  });
});
