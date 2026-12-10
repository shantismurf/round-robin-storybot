// sync-config's orphan report and helper/cleanup.js's safety check.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { isServerSavedSetting, findConfigOrphans, readConfigFileEntries } from '../sync-config.js';

describe('isServerSavedSetting', () => {
  test('a cfg row a server saved for itself is not reported', () => {
    assert.equal(isServerSavedSetting({ config_key: 'cfgGroundRules', guild_id: '123456789012345678' }), true);
    assert.equal(isServerSavedSetting({ config_key: 'cfgStarterStoryId', guild_id: 42 }), true);
  });
  test('a leftover cfg row on the guild 1 default is still reported, string or number id', () => {
    assert.equal(isServerSavedSetting({ config_key: 'cfgWeeklyRoundupThumbnail', guild_id: 1 }), false);
    assert.equal(isServerSavedSetting({ config_key: 'cfgWeeklyRoundupThumbnail', guild_id: '1' }), false);
  });
  test('non-cfg keys are always reported', () => {
    assert.equal(isServerSavedSetting({ config_key: 'txtManageSaveWarning', guild_id: '123' }), false);
  });
});

describe('findConfigOrphans (the sync report and helper/cleanup.js share it)', () => {
  const fileEntries = [{ config_key: 'txtLive', guild_id: 1 }, { config_key: 'cfgLive', guild_id: 1 }];
  test('lists rows no file declares, matched on guild and key', () => {
    const orphans = findConfigOrphans([
      { config_key: 'txtLive', guild_id: 1 },
      { config_key: 'txtGone', guild_id: 1 },
      { config_key: 'txtLive', guild_id: '555' },
    ], fileEntries);
    assert.deepEqual(orphans.map(r => `${r.guild_id}:${r.config_key}`), ['1:txtGone', '555:txtLive']);
  });
  test("never lists a server's own saved cfg setting", () => {
    const orphans = findConfigOrphans([{ config_key: 'cfgGroundRules', guild_id: '123' }, { config_key: 'cfgOld', guild_id: 1 }], fileEntries);
    assert.deepEqual(orphans.map(r => r.config_key), ['cfgOld']);
  });
  test('the real config files parse to entries, so cleanup never sees an empty list', () => {
    const entries = [...readConfigFileEntries().values()].flat();
    assert.ok(entries.length > 500);
  });
});
