// Named status codes for story-engine state fields.
// Values verified against db/init.sql + db/migrations/*.sql (see migration 015 for
// story.mode, migration 003 for story_entry's entry_status ENUM).
// Do not add unrelated numeric constants here (turn numbers, counts, Discord bit
// flags, etc.) — this file is scoped to the five state-machine fields below.

export const STORY_STATUS = Object.freeze({
  ACTIVE: 1,
  PAUSED: 2,
  CLOSED: 3,
  DELAYED: 4,
});

export const TURN_STATUS = Object.freeze({
  ENDED: 0,
  ACTIVE: 1,
});

export const JOB_STATUS = Object.freeze({
  PENDING: 0,
  IN_PROGRESS: 1,
  FAILED: 2,
  CANCELLED: 3,
  COMPLETED: 4,
});

export const WRITER_STATUS = Object.freeze({
  LEFT: 0,     // left on their own, or swept after leaving the server: may rejoin
  ACTIVE: 1,
  PAUSED: 2,
  REMOVED: 3,  // removed by an admin or the story's creator: may not rejoin
});

// Everyone who is in a story now. Pausing is not leaving: a paused writer keeps their editing rights.
export const CURRENT_WRITER_STATUSES = Object.freeze([WRITER_STATUS.ACTIVE, WRITER_STATUS.PAUSED]);

// Everyone who used to be in a story, however they went. Their entries keep their credit.
export const FORMER_WRITER_STATUSES = Object.freeze([WRITER_STATUS.LEFT, WRITER_STATUS.REMOVED]);

export const ENTRY_STATUS = Object.freeze({
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  DISCARDED: 'discarded',
  DELETED: 'deleted',
});

// story_entry_edit.change_type. NULL on a content version, which is what the table held before
// migration 027 — so the absence of a value is itself meaningful and there is no CONTENT member.
export const EDIT_CHANGE_TYPE = Object.freeze({
  REORDER: 'reorder',
  REASSIGN: 'reassign',
  // Migration 033. The newest delete row says who deleted an entry, which decides who may restore it.
  DELETE: 'delete',
  RESTORE: 'restore',
});

export const STORY_MODE = Object.freeze({
  NORMAL: 0,
  QUICK: 1,
  SLOW: 2,
});
