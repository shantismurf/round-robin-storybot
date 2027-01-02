import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { buildDeleteConfirm, buildEditPanel, buildEntryModal, EDIT_PANEL_CONFIG_KEYS, pagesAfterSave } from '../story/_editPanel.js';
import { chunkEntryContent, EDIT_PAGE_LIMIT } from '../utilities.js';
import { shippedConfig } from './_fakeConnection.js';

const cfg = Object.fromEntries(EDIT_PANEL_CONFIG_KEYS.map(k => [k, shippedConfig()[k]]));

const SINGLE_TEXT = 'Short entry text.';
const singlePage = () => chunkEntryContent(SINGLE_TEXT);
const multiPage = () => chunkEntryContent('word '.repeat(2000));
// What Add Page pushes onto the session: an empty page spanning no characters at the end.
const withAddedPage = () => {
  const chunks = singlePage();
  chunks.push({ text: '', start: SINGLE_TEXT.length, end: SINGLE_TEXT.length, isNew: true });
  return chunks;
};

const WRITER = { isStoryAdmin: false, isCurrentWriter: true, isAuthor: true, deletedBySelf: false, entryStatus: 'confirmed' };
const ADMIN = { ...WRITER, isStoryAdmin: true, isCurrentWriter: false, isAuthor: false };
const session = (over = {}) => {
  const entryStatus = over.entryStatus ?? 'confirmed';
  return {
    entryId: 99, entryStatus, chunks: singlePage(), chunkPage: 0, hasHistory: false, turnNumber: 7,
    storyTitle: 'My Story', guildStoryId: 42, authorName: 'Ana', editCfg: cfg, nextEntryId: null, fromList: false,
    ...over, access: { ...(over.access ?? WRITER), entryStatus },
  };
};

const walk = c => [c, ...(c.components ?? []).flatMap(walk), ...(c.groups ?? []).flatMap(g => g.components.flatMap(walk))];
const nodes = msg => msg.components.flatMap(c => walk(c.toJSON()));
const texts = msg => nodes(msg).filter(n => n.type === 10).map(n => n.content);
const byId = msg => Object.fromEntries(nodes(msg).filter(n => n.custom_id).map(n => [n.custom_id, n]));
const menu = msg => nodes(msg).find(n => n.groups);
const menuLabels = msg => menu(msg).groups.map(g => g.components.map(c => c.label));
const rows = msg => nodes(msg).filter(n => n.type === 1).map(r => r.components.map(c => c.label ?? (c.groups ? '⋯' : 'select')));

describe('EDIT_PANEL_CONFIG_KEYS', () => {
  test('every key is in the shipped config, once', () => {
    for (const key of EDIT_PANEL_CONFIG_KEYS) assert.equal(typeof cfg[key], 'string', `missing from db/config_files: ${key}`);
    assert.equal(new Set(EDIT_PANEL_CONFIG_KEYS).size, EDIT_PANEL_CONFIG_KEYS.length);
  });
});

describe('buildEditPanel', () => {
  test('a writer on a one-page entry', () => {
    const msg = buildEditPanel(session());
    assert.equal(msg.flags, MessageFlags.IsComponentsV2);
    assert.deepEqual(texts(msg), [
      '### #42 My Story · Turn #7', SINGLE_TEXT, `-# 17 / ${EDIT_PAGE_LIMIT} on this page of 17 in the full entry.`,
    ]);
    assert.deepEqual(rows(msg), [['Edit', '➕ Add Page', '⋯']]);
    assert.deepEqual(menuLabels(msg), [
      ['Repost to Story Thread', 'Export for Editing', 'Import Edited Entry'],
      ['Delete Entry'],
    ]);
  });

  test('a story admin with everything on', () => {
    const chunks = multiPage();
    const msg = buildEditPanel(session({
      access: ADMIN, chunks, chunkPage: chunks.length - 1, hasHistory: true, nextEntryId: 918, fromList: true,
    }));
    assert.equal(texts(msg)[0], `### #42 My Story · Turn #7 · Page ${chunks.length} of ${chunks.length}`);
    assert.deepEqual(rows(msg), [
      ['select'], ['← Prev', 'Next →'], ['Edit', '➕ Add Page', '⋯'], ['Next Entry →', '← Back to List'],
    ]);
    assert.deepEqual(menuLabels(msg), [
      ['Repost to Story Thread', 'Export for Editing', 'Import Edited Entry', 'History'],
      ['Change Order', 'Change Writer'],
      ['Delete Entry'],
    ]);
    assert.equal(byId(msg).story_edit_manage_delete.style, 2, 'Delete Entry is red');
    assert.ok('story_edit_next_entry_918' in byId(msg));
  });

  test('Add Page is only on the last page', () => {
    assert.ok(!('story_edit_add_page' in byId(buildEditPanel(session({ chunks: multiPage() })))));
  });

  test('a writer never gets Next Entry', () => {
    assert.ok(!Object.keys(byId(buildEditPanel(session({ nextEntryId: 918 })))).some(id => id.startsWith('story_edit_next_entry_')));
  });

  test('a deleted entry: flag for a turn number, Restore Entry beside ⋯, edits off', () => {
    const msg = buildEditPanel(session({ access: ADMIN, entryStatus: 'deleted', hasHistory: true, turnNumber: null }));
    assert.equal(texts(msg)[0], '### #42 My Story · [DELETED]');
    assert.deepEqual(rows(msg), [['Edit', '➕ Add Page', 'Restore Entry', '⋯']]);
    const ids = byId(msg);
    for (const id of ['open_modal', 'add_page', 'repost', 'import_file', 'manage_order', 'manage_writer']) {
      assert.equal(ids[`story_edit_${id}`].disabled, true, `${id} is off`);
    }
    for (const id of ['manage_restore', 'export_file', 'browse_history']) {
      assert.equal(ids[`story_edit_${id}`].disabled, false, `${id} is on`);
    }
    assert.ok(!('story_edit_manage_delete' in ids));
  });

  test('a writer gets Restore Entry only on what they deleted', () => {
    const shown = deletedBySelf => 'story_edit_manage_restore' in byId(buildEditPanel(session({ entryStatus: 'deleted', access: { ...WRITER, deletedBySelf } })));
    assert.equal(shown(true), true);
    assert.equal(shown(false), false);
  });

  // An empty text display is rejected by Discord, and a page from Add Page is empty until saved.
  test('an empty added page draws without its text', () => {
    const msg = buildEditPanel(session({ chunks: withAddedPage(), chunkPage: 1 }));
    assert.equal(texts(msg).length, 2);
    assert.ok(texts(msg)[1].startsWith('-# 0 /'));
  });

  test('the fullest panel stays inside the V2 limits', () => {
    // 1,000 pages of 3,800 characters, the longest title the session keeps, and a page whose
    // paragraph break falls just past the limit.
    const chunks = Array.from({ length: 1000 }, (_, i) => ({ text: 'x'.repeat(EDIT_PAGE_LIMIT) + '\n\n', start: i * 3802, end: (i + 1) * 3802 }));
    const msg = buildEditPanel(session({
      access: ADMIN, chunks, chunkPage: 999, hasHistory: true, nextEntryId: 918, fromList: true,
      storyTitle: 'T'.repeat(50) + '…', guildStoryId: 99999, turnNumber: 99999,
    }));
    const all = nodes(msg);
    assert.ok(all.length <= 40, `${all.length} components`);
    assert.ok(texts(msg).join('').length <= 4000, `${texts(msg).join('').length} characters`);
    assert.ok(menu(msg).groups.flatMap(g => g.components).length <= 8);
    for (const row of all.filter(n => n.type === 1)) assert.ok(row.components.length <= 5);
    assert.equal(all.find(n => n.options).options.length, 25);
  });
});

describe('buildDeleteConfirm', () => {
  test('names the turn and writer, and carries the entry in its button', () => {
    const msg = buildDeleteConfirm(session());
    assert.equal(msg.flags, MessageFlags.IsComponentsV2);
    assert.equal(texts(msg)[0], '### Delete Turn 7 — Ana?');
    assert.deepEqual(rows(msg), [['Delete Entry', 'Cancel']]);
    assert.equal(byId(msg).story_edit_delete_confirm_99.style, 4);
  });
});

describe('pagesAfterSave', () => {
  const joined = pages => pages.map(p => p.text).join('');
  const contiguous = pages => pages.every((p, i) => p.end - p.start === p.text.length && p.start === (pages[i - 1]?.end ?? 0));

  test('later pages keep their text and move by the change in length', () => {
    const before = multiPage();
    const after = pagesAfterSave(before, 0, 'Shorter. ', 0);
    assert.equal(after.length, before.length);
    assert.equal(after[1].text, before[1].text);
    assert.ok(contiguous(after));
  });

  test('a page saved past the limit is split, so the panel can show it', () => {
    const before = multiPage();
    const text = 'y'.repeat(4000);
    const after = pagesAfterSave(before, 1, text, before[1].start);
    assert.equal(after.length, before.length + 1);
    assert.equal(joined(after), before[0].text + text + before[2].text);
    assert.ok(after.every(p => p.text.length <= EDIT_PAGE_LIMIT + 2));
    assert.ok(contiguous(after));
  });

  test('an added page stops being new once it is saved', () => {
    const after = pagesAfterSave(withAddedPage(), 1, '\n\nMore.', SINGLE_TEXT.length);
    assert.deepEqual(after[1], { text: '\n\nMore.', start: SINGLE_TEXT.length, end: SINGLE_TEXT.length + 7 });
  });
});

describe('buildEntryModal', () => {
  const state = (chunks, chunkPage) => ({ entryId: 99, chunks, chunkPage, editCfg: cfg });

  test('nests the text input inside a label carrying the page hint', () => {
    const chunks = multiPage();
    const json = buildEntryModal(state(chunks, 1)).toJSON();
    const label = json.components[0];
    assert.equal(label.component.custom_id, 'entry_content');
    assert.equal(
      label.description,
      `Page 2 of ${chunks.length} · ${chunks[1].text.length} of ${EDIT_PAGE_LIMIT} characters used.`
    );
  });

  // The hint points at Add Page only where the button is, which is the last page.
  test('the Add Page sentence is on the last page and nowhere else', () => {
    const chunks = multiPage();
    const last = buildEntryModal(state(chunks, chunks.length - 1)).toJSON().components[0];
    assert.ok(last.description.endsWith('then use ➕ Add Page for more room.'));
    const middle = buildEntryModal(state(chunks, 1)).toJSON().components[0];
    assert.ok(!middle.description.includes('Add Page'));
  });

  test('the hint is a label description, not a placeholder', () => {
    // A placeholder never renders over a pre-filled value, which is why the previous
    // save-and-reopen hint was invisible. Guards against it regressing to one.
    const json = buildEntryModal(state(multiPage(), 0)).toJSON();
    assert.equal(json.components[0].component.placeholder, undefined);
    assert.ok(json.components[0].description);
  });

  test('hint stays well inside the 1024-character label-description cap', () => {
    const chunks = Array.from({ length: 200 }, () => ({ text: 'x'.repeat(EDIT_PAGE_LIMIT), start: 0, end: 760000 }));
    const json = buildEntryModal(state(chunks, 199)).toJSON();
    assert.ok(json.components[0].description.length <= 1024);
  });

  test('single-page entry gets no page suffix in the modal title', () => {
    assert.equal(buildEntryModal(state(singlePage(), 0)).toJSON().title, 'Edit Entry');
  });

  test('an empty added page opens with an empty value', () => {
    const json = buildEntryModal(state(withAddedPage(), 1)).toJSON();
    assert.equal(json.components[0].component.value, '');
  });

  test('carries the page in the customId so Discord cannot cache across pages', () => {
    const chunks = multiPage();
    const lastPage = chunks.length - 1;
    assert.equal(
      buildEntryModal(state(chunks, lastPage)).toJSON().custom_id,
      `story_edit_modal_99_p${lastPage}`
    );
  });
});

describe('added-page append semantics', () => {
  // Mirrors what handleEditModalSubmit does for an isNew chunk: append at the freshly-read
  // content length, with the paragraph break the page has no seam of its own to supply.
  const appended = (content, text) => {
    const needsBreak = !content ? '' : content.endsWith('\n\n') ? '' : content.endsWith('\n') ? '\n' : '\n\n';
    return content + needsBreak + text;
  };

  test('separates appended text from the previous page with a paragraph break', () => {
    assert.equal(appended('End of prose.', 'New page.'), 'End of prose.\n\nNew page.');
  });
  test('does not stack breaks when the entry already ends with one', () => {
    assert.equal(appended('End of prose.\n\n', 'New page.'), 'End of prose.\n\nNew page.');
  });
  test('completes a single trailing newline rather than adding two', () => {
    assert.equal(appended('End of prose.\n', 'New page.'), 'End of prose.\n\nNew page.');
  });
  test('adds no leading break to an entry that is empty', () => {
    assert.equal(appended('', 'New page.'), 'New page.');
  });

  test('re-chunking the appended content keeps the new text reachable', () => {
    const content = appended('word '.repeat(2000), 'The appended page.');
    const chunks = chunkEntryContent(content);
    assert.ok(chunks[chunks.length - 1].text.includes('The appended page.'));
    assert.equal(chunks[chunks.length - 1].end, content.length);
  });
});
