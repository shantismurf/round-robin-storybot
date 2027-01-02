-- Migration 033: entry deletions and restores join the entry's history.
--
-- story_entry_edit already records who moved a turn or changed its writer (migration 027).
-- Writers can now delete their own entries, and may restore only what they deleted themselves,
-- so the bot has to know who deleted an entry. The newest delete row on an entry answers that.
--
-- No backfill: before this only story admins could delete, so a deleted entry with no delete
-- row counts as deleted by a story admin.
--
-- NOTE no semicolons inside these comments. The migration runner splits the file on the
-- statement separator before it strips comment text.

ALTER TABLE story_entry_edit
  MODIFY COLUMN change_type ENUM('reorder', 'reassign', 'delete', 'restore') NULL;
