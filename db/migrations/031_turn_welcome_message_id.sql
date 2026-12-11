-- Migration 031: each turn remembers its welcome post.
--
-- The turn thread's welcome post (instructions plus the Finalize, Pass and View Last Entry
-- buttons) was sent once at turn start and never touched again, so a story mode change, an
-- Extend or a Resume left it showing the old mode and the old deadline. Storing its message id
-- lets story/_turnThread.js edit it in place. See docs/plans/PLAN-turn-sync-on-mode-change.md.
--
-- NULL for quick mode turns (no turn thread) and for turns started before this migration. Those
-- fall back to a posted notice instead of an edit, so no backfill is needed.
--
-- NOTE no semicolons inside these comments. The migration runner splits the file on the
-- statement separator before it strips comment text.

ALTER TABLE turn
  ADD COLUMN IF NOT EXISTS welcome_message_id VARCHAR(255) NULL;
