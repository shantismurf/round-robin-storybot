/**
 * _editAccess.js — who may do what to an entry.
 *
 * Every way into the edit panel, every click on it and every save asks here, so the panel never
 * depends on how it was opened. Rights are read fresh each time: a writer who leaves the story
 * with the panel open loses it on their next click.
 *
 * "Story admin" means a server admin, the story's creator, or someone with the story admin role
 * if one is configured. "Current writer" means active or paused (LeeAnn, 2027-01-02: pausing
 * isn't disciplinary).
 */

import { checkIsAdmin, checkIsCreator, log } from '../utilities.js';
import { CURRENT_WRITER_STATUSES, EDIT_CHANGE_TYPE, ENTRY_STATUS, WRITER_STATUS } from '../constants.js';
import { deletedBySubquery } from './_entryChangeLog.js';

/** Is this person a story admin for this story? */
export async function checkIsStoryAdmin(connection, interaction, guildId, storyId) {
  if (await checkIsAdmin(connection, interaction, guildId)) return true;
  return await checkIsCreator(connection, storyId, interaction.user.id);
}

/**
 * This person's standing in a story.
 * @returns {Promise<{ isStoryAdmin: boolean, isCurrentWriter: boolean, isActiveWriter: boolean, wasWriter: boolean }>}
 */
export async function readStoryStanding(connection, interaction, guildId, storyId) {
  const isStoryAdmin = Boolean(await checkIsStoryAdmin(connection, interaction, guildId, storyId));
  const [rows] = await connection.execute(
    `SELECT sw_status FROM story_writer WHERE story_id = ? AND discord_user_id = ?`,
    [storyId, interaction.user.id]
  );
  const isCurrentWriter = rows.some(r => CURRENT_WRITER_STATUSES.includes(Number(r.sw_status)));
  return {
    isStoryAdmin,
    isCurrentWriter,
    isActiveWriter: rows.some(r => Number(r.sw_status) === WRITER_STATUS.ACTIVE),
    wasWriter: rows.length > 0 && !isCurrentWriter,
  };
}

/**
 * This person's rights to one entry, or null when the entry doesn't exist.
 * @returns {Promise<null | { isStoryAdmin: boolean, isCurrentWriter: boolean, isAuthor: boolean,
 *   deletedBySelf: boolean, entryStatus: string }>}
 */
export async function readEntryAccess(connection, interaction, guildId, entryId) {
  const [rows] = await connection.execute(
    `SELECT se.entry_status, sw.story_id, sw.discord_user_id AS author_id,
            ${deletedBySubquery()} AS deleted_by
     FROM story_entry se
     JOIN turn t ON se.turn_id = t.turn_id
     JOIN story_writer sw ON t.story_writer_id = sw.story_writer_id
     WHERE se.story_entry_id = ?`,
    [EDIT_CHANGE_TYPE.DELETE, entryId]
  );
  if (rows.length === 0) return null;
  const entry = rows[0];
  const { isStoryAdmin, isCurrentWriter } = await readStoryStanding(connection, interaction, guildId, entry.story_id);
  return {
    isStoryAdmin,
    isCurrentWriter,
    isAuthor: String(entry.author_id) === String(interaction.user.id),
    deletedBySelf: entry.deleted_by !== null && String(entry.deleted_by) === String(interaction.user.id),
    entryStatus: entry.entry_status,
  };
}

// What a person can ask to do. `restoreVersion` is History's Restore This Version: on a deleted
// entry it also brings the entry back, so there it follows Restore Entry's rule.
export const EDIT_ACTION = Object.freeze({
  VIEW: 'view',
  EDIT: 'edit',
  HISTORY: 'history',
  RESTORE_VERSION: 'restoreVersion',
  REPOST: 'repost',
  EXPORT: 'export',
  IMPORT: 'import',
  DELETE: 'delete',
  RESTORE: 'restore',
  CHANGE_ORDER: 'changeOrder',
  CHANGE_WRITER: 'changeWriter',
  NEXT_ENTRY: 'nextEntry',
});

const ADMIN_ONLY = new Set([EDIT_ACTION.CHANGE_ORDER, EDIT_ACTION.CHANGE_WRITER, EDIT_ACTION.NEXT_ENTRY]);
// Off on a deleted entry until it is restored.
const LIVE_ONLY = new Set([
  EDIT_ACTION.EDIT, EDIT_ACTION.REPOST, EDIT_ACTION.IMPORT, EDIT_ACTION.DELETE,
  EDIT_ACTION.CHANGE_ORDER, EDIT_ACTION.CHANGE_WRITER,
]);

/**
 * Why this action is refused, as the config key of the message to show, or null when it is allowed.
 * @param {object|null} access from readEntryAccess
 * @param {string} action an EDIT_ACTION
 */
export function refusalFor(access, action) {
  if (!access) return 'txtEditEntryNotFound';
  const isDeleted = access.entryStatus === ENTRY_STATUS.DELETED;

  if (!access.isStoryAdmin) {
    if (!access.isAuthor || ADMIN_ONLY.has(action)) return 'txtEditNotAuthorized';
    if (!access.isCurrentWriter) return 'txtEditNotCurrentWriter';
  }

  if (action === EDIT_ACTION.RESTORE && !isDeleted) return 'txtManageEntryAlreadyConfirmed';
  if (isDeleted) {
    if (LIVE_ONLY.has(action)) return 'txtManageEntryAlreadyDeleted';
    const restores = action === EDIT_ACTION.RESTORE || action === EDIT_ACTION.RESTORE_VERSION;
    if (restores && !access.isStoryAdmin && !access.deletedBySelf) return 'txtEditRestoreNotAllowed';
  }
  return null;
}

export const isAllowed = (access, action) => refusalFor(access, action) === null;

/** How someone is acting on an entry, for the logs. */
export function actingAs(access) {
  return access.isAuthor && access.isCurrentWriter ? 'writer' : 'story admin';
}

/** The one log line for a refused action. */
export function logRefusal(interaction, { storyId, entryId, action, reason }) {
  log(`Edit panel refused ${action} for ${interaction.user.username} (${interaction.user.id}) on story ${storyId}, entry ${entryId}: ${reason}`, { show: true, guildName: interaction?.guild?.name });
}
