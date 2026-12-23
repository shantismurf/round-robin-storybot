import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validateJoinEligibility } from '../story/join.js';
import { makeFakeConnection } from './_fakeConnection.js';

// validateJoinEligibility's query sequence:
//  1. SELECT s.*, writer count (story lookup)
//  2. SELECT existing writer row for this user
//  3. [if a rejection needs a config message] SELECT config_value

describe('validateJoinEligibility', () => {
  test('rejects when the story does not exist', async () => {
    const conn = makeFakeConnection([
      [],
      [{ config_value: 'Story not found' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, false);
  });

  test('rejects a closed story', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 3, allow_joins: 1, max_writers: null, current_writers: 2 }],
      [], // no writer row
      [{ config_value: 'Story is closed' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, false);
  });

  test('rejects when joins are disabled', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 1, allow_joins: 0, max_writers: null, current_writers: 2 }],
      [], // no writer row
      [{ config_value: 'Joins closed' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, false);
  });

  test('rejects when the story is at max capacity', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 1, allow_joins: 1, max_writers: 3, current_writers: 3 }],
      [], // no writer row
      [{ config_value: 'Story is full (max [max_writers])' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, false);
    assert.match(result.error, /3/);
  });

  test('tells someone already in a full, closed story that they joined, not that it is full', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 3, allow_joins: 0, max_writers: 2, current_writers: 2 }],
      [{ story_writer_id: 55, sw_status: 1 }],
      [{ config_value: 'Already joined' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.error, 'Already joined');
  });

  test('rejects a user who already has an active writer row', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 1, allow_joins: 1, max_writers: null, current_writers: 2 }],
      [{ story_writer_id: 55, sw_status: 1 }], // existing writer row
      [{ config_value: 'Already joined' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, false);
  });

  for (const [label, status] of [['paused', 2], ['removed', 3]]) {
    test(`rejects a ${label} writer before the form opens`, async () => {
      const conn = makeFakeConnection([
        [{ story_id: 1, story_status: 1, allow_joins: 1, max_writers: null, current_writers: 2 }],
        [{ story_writer_id: 55, sw_status: status, pen_name: 'Ana' }],
        [{ config_value: 'No' }],
      ]);
      const result = await validateJoinEligibility(conn, 1, 1, 'user1');
      assert.equal(result.success, false);
    });
  }

  test('lets a writer who left rejoin, and returns their old row', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 1, allow_joins: 1, max_writers: 5, current_writers: 2 }],
      [{ story_writer_id: 55, sw_status: 0, pen_name: 'Ana' }],
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, true);
    assert.equal(result.formerWriter.pen_name, 'Ana');
  });

  test('succeeds when all conditions are met', async () => {
    const conn = makeFakeConnection([
      [{ story_id: 1, story_status: 1, allow_joins: 1, max_writers: 5, current_writers: 2 }],
      [], // no existing writer row
    ]);
    const result = await validateJoinEligibility(conn, 1, 1, 'user1');
    assert.equal(result.success, true);
    assert.equal(result.story.story_id, 1);
  });
});
