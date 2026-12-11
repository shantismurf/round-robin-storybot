import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { makeFakeConnection } from './_fakeConnection.js';
import { timedReminderAt, deadlineAfterModeChange, scheduleTurnJobs } from '../story/_turnRetime.js';
import { handleFinalizeEntry } from '../story/_writeFinalize.js';
import { STORY_MODE, JOB_STATUS } from '../constants.js';

const HOUR = 60 * 60 * 1000;

describe('timedReminderAt', () => {
  test('a fresh 24h turn with a 50% reminder fires 12h from now', () => {
    const now = Date.UTC(2026, 11, 11, 12);
    const at = timedReminderAt(new Date(now + 24 * HOUR), 24, 50, now);
    assert.equal(at.getTime(), now + 12 * HOUR);
  });

  test('an extended deadline moves the reminder with it', () => {
    const now = Date.UTC(2026, 11, 11, 12);
    // 24h turn, 75% reminder = 6h before the deadline, deadline now 30h away
    const at = timedReminderAt(new Date(now + 30 * HOUR), 24, 75, now);
    assert.equal(at.getTime(), now + 24 * HOUR);
  });

  test('a reminder moment already passed is skipped', () => {
    const now = Date.UTC(2026, 11, 11, 12);
    assert.equal(timedReminderAt(new Date(now + 2 * HOUR), 24, 50, now), null);
  });

  test('no deadline or no reminder setting gives no reminder', () => {
    assert.equal(timedReminderAt(null, 24, 50), null);
    assert.equal(timedReminderAt(new Date(Date.now() + 24 * HOUR), 24, 0), null);
  });
});

describe('deadlineAfterModeChange', () => {
  const current = new Date(Date.UTC(2026, 11, 12, 0));

  test('into Slow clears the deadline', () => {
    assert.equal(deadlineAfterModeChange(STORY_MODE.NORMAL, STORY_MODE.SLOW, current, 24), null);
    assert.equal(deadlineAfterModeChange(STORY_MODE.QUICK, STORY_MODE.SLOW, current, 24), null);
  });

  test('out of Slow gives a fresh full turn from now', () => {
    const before = Date.now();
    const result = deadlineAfterModeChange(STORY_MODE.SLOW, STORY_MODE.NORMAL, null, 48);
    const after = Date.now();
    assert.ok(result.getTime() >= before + 48 * HOUR && result.getTime() <= after + 48 * HOUR);
  });

  test('between Normal and Quick the deadline is kept', () => {
    assert.equal(deadlineAfterModeChange(STORY_MODE.NORMAL, STORY_MODE.QUICK, current, 24).getTime(), current.getTime());
    assert.equal(deadlineAfterModeChange(STORY_MODE.QUICK, STORY_MODE.NORMAL, current, 24).getTime(), current.getTime());
  });
});

describe('scheduleTurnJobs', () => {
  const baseTurn = { turn_id: 7, story_id: 3, guild_id: '99', discord_user_id: '555', turn_length_hours: 24, reminder_timing: 50 };

  test('a timed turn cancels old jobs, then schedules a timeout and a reminder', async () => {
    const conn = makeFakeConnection([[], [], []]);
    const endsAt = new Date(Date.now() + 24 * HOUR);
    const jobs = await scheduleTurnJobs(conn, { ...baseTurn, mode: STORY_MODE.NORMAL }, endsAt);

    assert.match(conn.calls[0].sql, /UPDATE job SET job_status/);
    assert.deepEqual(conn.calls[0].params, [JOB_STATUS.CANCELLED, 7, JOB_STATUS.PENDING]);
    assert.deepEqual(jobs.map(j => j.type), ['turnTimeout', 'turnReminder']);
    assert.equal(conn.calls[1].params[0], 'turnTimeout');
    assert.equal(conn.calls[1].params[2].getTime(), endsAt.getTime());
    assert.deepEqual(JSON.parse(conn.calls[1].params[1]), { turnId: 7, storyId: 3, guildId: '99' });
    assert.equal(conn.calls[2].params[0], 'turnReminder');
  });

  test('a slow turn gets only the repeating reminder, never a timeout', async () => {
    const conn = makeFakeConnection([[], []]);
    const jobs = await scheduleTurnJobs(conn, { ...baseTurn, mode: STORY_MODE.SLOW, reminder_timing: 12 }, null);
    assert.deepEqual(jobs.map(j => j.type), ['turnSlowReminder']);
    assert.equal(JSON.parse(conn.calls[1].params[1]).reminderHours, 12);
    assert.equal(conn.calls.length, 2);
  });

  test('a slow turn with reminders off only cancels', async () => {
    const conn = makeFakeConnection([[]]);
    const jobs = await scheduleTurnJobs(conn, { ...baseTurn, mode: STORY_MODE.SLOW, reminder_timing: 0 }, null);
    assert.deepEqual(jobs, []);
    assert.equal(conn.calls.length, 1);
  });
});

describe('Finalize guard', () => {
  test('Finalize on a story now in Quick mode replies with the /story write pointer and saves nothing', async () => {
    const replies = [];
    const interaction = {
      customId: 'finalize_entry_3',
      guild: { id: '99', name: 'Test Guild' },
      channel: { id: '1234' },
      user: { id: '555', username: 'writer' },
      member: { permissions: { has: () => false }, roles: { cache: { some: () => false } } },
      deferReply: async () => {},
      editReply: async (msg) => replies.push(msg),
    };
    const conn = makeFakeConnection([
      [{ config_value: 'Story Admin' }],                                    // cfgAdminRoleName
      [{ turn_id: 7, thread_id: '1234', discord_user_id: '555', mode: STORY_MODE.QUICK, guild_story_id: 12, turn_number: 4 }],
      [{ config_value: 'Now Quick. Use `/story write [story_id]`.' }],      // txtFinalizeQuickMode
    ]);
    await handleFinalizeEntry(conn, interaction);
    assert.equal(replies.length, 1);
    assert.equal(replies[0].content, 'Now Quick. Use `/story write 12`.');
    assert.equal(conn.calls.length, 3);
  });
});
