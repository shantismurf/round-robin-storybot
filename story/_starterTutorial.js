/**
 * The guided starter story's state, read from the database: is this story's tutorial still
 * running, who are the stranger and the admin, and how far has it got. DB-only, so PickNextWriter
 * can use it without pulling in Discord code (story/_strangerTurn.js holds the Discord side).
 *
 * Nothing new is stored. The starter story is the one named by a guild's cfgStarterStoryId row,
 * the stranger is its first writer (seedStarterOpening inserts it before anyone else) and the
 * admin is its second (the admin who ran setup, added by CreateStory straight after). The tutorial
 * runs while the stranger is still an active writer, and its progress is counted from the
 * stranger's and the admin's confirmed entries. Starter stories made before 3.16.1 had the
 * stranger leave at creation, so they never read as a running tutorial.
 *
 * See docs/plans/PLAN-guided-starter-story.md.
 */
import { log } from '../utilities.js';
import { WRITER_STATUS, ENTRY_STATUS, TURN_STATUS } from '../constants.js';

/**
 * The SQL fragment PickNextWriter folds into its first query, so an ordinary story pays nothing
 * extra on a turn change: 1 when the story is some server's starter story, else NULL.
 */
export const IS_STARTER_STORY_SQL =
  `(SELECT 1 FROM config WHERE config_key = 'cfgStarterStoryId' AND config_value = CAST(? AS CHAR) LIMIT 1)`;

/**
 * Returns the running tutorial for a story known to be a starter story, or null when the stranger
 * has already left. { strangerWriterId, strangerUserId, strangerName, adminWriterId, adminUserId,
 * adminName, adminActive }.
 */
export async function readStarterTutorial(connection, storyId) {
  const [writers] = await connection.execute(
    `SELECT story_writer_id, discord_user_id, discord_display_name, sw_status
     FROM story_writer WHERE story_id = ? ORDER BY story_writer_id ASC LIMIT 2`,
    [storyId]
  );
  const [stranger, admin] = writers;
  if (!stranger || !admin || stranger.sw_status !== WRITER_STATUS.ACTIVE) return null;
  return {
    strangerWriterId: stranger.story_writer_id,
    strangerUserId: String(stranger.discord_user_id),
    strangerName: stranger.discord_display_name,
    adminWriterId: admin.story_writer_id,
    adminUserId: String(admin.discord_user_id),
    adminName: admin.discord_display_name,
    adminActive: admin.sw_status === WRITER_STATUS.ACTIVE,
  };
}

/** Same, for callers that don't yet know whether the story is a starter story. */
export async function getStarterTutorial(connection, storyId) {
  const [[row]] = await connection.execute(`SELECT ${IS_STARTER_STORY_SQL} AS is_starter`, [storyId]);
  if (!row?.is_starter) return null;
  return readStarterTutorial(connection, storyId);
}

/** How many confirmed entries a writer has in the story. */
export async function countConfirmedEntries(connection, storyWriterId) {
  const [[row]] = await connection.execute(
    `SELECT COUNT(*) AS n FROM story_entry se JOIN turn t ON se.turn_id = t.turn_id
     WHERE t.story_writer_id = ? AND se.entry_status = ?`,
    [storyWriterId, ENTRY_STATUS.CONFIRMED]
  );
  return Number(row?.n ?? 0);
}

/** How many of a writer's turns have ended. Before the admin's first entry, each one was a pass. */
export async function countEndedTurns(connection, storyWriterId) {
  const [[row]] = await connection.execute(
    `SELECT COUNT(*) AS n FROM turn WHERE story_writer_id = ? AND turn_status = ?`,
    [storyWriterId, TURN_STATUS.ENDED]
  );
  return Number(row?.n ?? 0);
}

/**
 * Which stranger turn comes next, from the stranger's finished entries: 1 (only the opening) means
 * Turn 3, 2 means Turn 5. Before the admin has finished an entry of their own, the stranger takes
 * no turn at all and the pen goes straight back to them (LeeAnn, 2026-12-10).
 */
export function strangerStage(strangerEntries, adminEntries) {
  if (strangerEntries <= 1 && adminEntries === 0) return 'pass';
  if (strangerEntries <= 1) return 'turn3';
  if (strangerEntries === 2) return 'turn5';
  return 'done';
}

/**
 * PickNextWriter's tutorial branch. While the tutorial runs, the pen only moves between the
 * stranger and the admin, however many people join or how the queue was changed (LeeAnn,
 * 2026-12-10): after the stranger, the admin, and after anyone else, the stranger.
 *
 * Handing the pen to the admin also pins the stranger as next writer (next_writer_id, the same
 * thing Manage Turns > Next sets), so the status post shows it coming back. Handing it to the
 * stranger clears the pin.
 *
 * Safety valve: if the admin has left, the stranger leaves too instead of talking to itself, and
 * the caller picks a writer the normal way. Returns a story_writer_id, or undefined for "not
 * mine, pick normally".
 */
export async function pickTutorialWriter(connection, storyId, tutorial) {
  if (!tutorial.adminActive) {
    await connection.execute(
      `UPDATE story_writer SET sw_status = ?, left_at = NOW() WHERE story_writer_id = ?`,
      [WRITER_STATUS.LEFT, tutorial.strangerWriterId]
    );
    await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ?`, [storyId]);
    log(`pickTutorialWriter: admin ${tutorial.adminName} (${tutorial.adminUserId}) has left starter story ${storyId}, so the stranger leaves too`, { show: true });
    return undefined;
  }

  const [[lastTurn]] = await connection.execute(
    `SELECT t.story_writer_id FROM turn t JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE sw.story_id = ? ORDER BY t.turn_id DESC LIMIT 1`,
    [storyId]
  );
  if (lastTurn?.story_writer_id === tutorial.strangerWriterId) {
    await connection.execute(`UPDATE story SET next_writer_id = ? WHERE story_id = ?`, [tutorial.strangerWriterId, storyId]);
    log(`pickTutorialWriter: starter story ${storyId}, the pen goes back to the admin ${tutorial.adminName}`, { show: false });
    return tutorial.adminWriterId;
  }
  await connection.execute(`UPDATE story SET next_writer_id = NULL WHERE story_id = ?`, [storyId]);
  log(`pickTutorialWriter: starter story ${storyId}, the pen goes to the stranger`, { show: false });
  return tutorial.strangerWriterId;
}
