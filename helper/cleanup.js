/**
 * cleanup.js
 * Deletes config rows that no config_files SQL file declares any more: exactly the list the
 * config sync prints on every deploy as "key(s) in DB not found in the config files". Both use
 * findConfigOrphans() in sync-config.js, so there is no hand-kept list to update.
 *
 * Never touched: SETUP_ONLY_KEYS (setup and runtime state such as cfgFaqPostIds) and any cfg
 * setting a server saved for itself (any guild but 1).
 *
 * Usage (from any folder):
 *   node helper/cleanup.js           dry run: lists what would be deleted, changes nothing
 *   node helper/cleanup.js --apply   deletes those rows
 */

import { DB, loadConfig, formattedDate } from '../utilities.js';
import { readConfigFileEntries, findConfigOrphans, SETUP_ONLY_KEYS } from '../sync-config.js';

async function main() {
  const apply = process.argv.includes('--apply');
  const config = loadConfig();
  const db = new DB(config.db);
  const connection = await db.connect();

  try {
    const fileEntries = [...readConfigFileEntries().values()].flat();
    if (fileEntries.length === 0) {
      // A missing or unreadable config folder would make every row look orphaned.
      console.log(`${formattedDate()}: No config file entries found, so nothing is deleted. Check db/config_files.`);
      return;
    }
    const placeholders = SETUP_ONLY_KEYS.map(() => '?').join(',');
    const [dbRows] = await connection.execute(
      `SELECT config_key, guild_id FROM config WHERE config_key NOT IN (${placeholders})`,
      SETUP_ONLY_KEYS
    );
    const orphans = findConfigOrphans(dbRows, fileEntries);

    if (orphans.length === 0) {
      console.log(`${formattedDate()}: No orphan keys in the DB. Nothing to delete.`);
      return;
    }
    console.log(`${formattedDate()}: ${orphans.length} orphan key(s) ${apply ? 'to delete' : 'found (dry run, nothing deleted)'}:`);
    for (const row of orphans) console.log(`  - ${row.config_key} (guild ${row.guild_id})`);

    if (!apply) {
      console.log(`${formattedDate()}: Run again with --apply to delete them.`);
      return;
    }
    let deleted = 0;
    for (const row of orphans) {
      const [result] = await connection.execute(
        `DELETE FROM config WHERE config_key = ? AND guild_id = ?`,
        [row.config_key, row.guild_id]
      );
      deleted += result.affectedRows;
    }
    console.log(`${formattedDate()}: Deleted ${deleted} row(s).`);
  } finally {
    await db.disconnect();
  }
}

main().catch(err => {
  console.error(`${formattedDate()}: Cleanup failed:`, err);
  process.exit(1);
});
