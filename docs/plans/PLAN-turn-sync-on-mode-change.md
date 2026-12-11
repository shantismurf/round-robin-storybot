# Turn sync on story mode change

Status: Built, PR #117 open, awaiting LeeAnn's merge. Version 3.15.0 approved 2026-12-11.
Created: 2026-12-09
Last Updated: 2026-12-11

Drafted and reviewed as a Claude Doc ("Plan: keep turn posts in sync when story mode changes"),
approved by LeeAnn 2026-12-11 ("Okay lets implement this"). This file is the repo copy.

## Problem

When an admin changes a story's mode while a turn is running, Save Settings
(`story/_manageSave.js`) wrote the new mode to the story row and refreshed the status post, but
never touched the running turn. A turn's deadline and timer jobs are set once at turn start, so
it kept acting like its old mode until it ended. The turn thread's welcome post was never
updated for anything, and its message id was not stored.

Turn length changes are unchanged: a new length applies from the next turn (decided
2026-10-04), and Save already tells the admin so. The deadline only moves when the new mode
requires it (to or from Slow). Otherwise the admin moves it with Extend (LeeAnn, 2026-12-09).

## What happens on each mode switch

| Switch | Before the fix | Deadline after | Turn thread and welcome post | Notices |
| --- | --- | --- | --- | --- |
| Normal to Slow | Old timeout still fired and ended the turn. Status post kept the end time. | Cleared. Timeout and reminder cancelled, slow reminder scheduled. | Welcome post edited to the slow version. | Turn thread and writer. |
| Quick to Slow | Writer stranded: no turn thread, `/story write` refused. | Cleared. | New turn thread with the slow welcome post. | Story thread and writer, linking the new thread. |
| Slow to Normal | Turn never timed out. Slow reminders kept firing. | Now plus the story's turn length. | Welcome post edited with the new deadline. | Turn thread and writer. |
| Slow to Quick | As above, and the writer was told to Finalize. | Now plus turn length. | Welcome post edited to the "now Quick" text, Finalize removed, thread stays open. | Turn thread and writer. |
| Normal to Quick | Worked, but only Finalize was explained. Finalize still posted the entry. | Kept. | Same edit as Slow to Quick. Finalize refuses. | Turn thread and writer. |
| Quick to Normal | Writer stranded. | Kept. | New turn thread with the normal welcome post. | Story thread and writer. |

A paused story keeps its jobs cancelled (Resume schedules them for the mode it finds) and its
notices leave out the deadline, since Resume sets and announces a fresh one.

## Design

1. `turn.welcome_message_id` (migration 031), written by `postWelcomeMessage()`. Older turns
   have none and fall back to the posted notice.
2. `story/_turnThread.js`: `buildWelcomePost` builds the post from the story's current mode and
   the turn's deadline. `refreshWelcomePost` edits the stored post in place. `openTurnThread`
   (moved out of `NextTurn`) is used by `NextTurn` and by a switch out of Quick.
   `loadActiveTurnContext` loads the live turn with its writer and story.
3. `story/_turnRetime.js`: `scheduleTurnJobs` is the single place a turn's timer jobs are set
   (NextTurn, Resume, Extend, mode change). `timedReminderAt` keeps the reminder the same
   distance before the deadline, so Extend moves it too. `deadlineAfterModeChange` encodes the
   rule above. `applyModeChange` ties it together and never throws, since Save has landed.
4. Save calls `applyModeChange` before its status post refresh when the mode changed.
5. Finalize guard: `handleFinalizeEntry` refuses on a Quick story with `txtFinalizeQuickMode`.
6. `confirmEntry` (quick write) closes a leftover turn thread with `endTurnThread`.
7. Extend and Resume refresh the welcome post. Extend is disabled on slow mode stories.
8. Resume reads mode and turn length from the saved story, not the panel's staged state.

## Turn start logging (added 2026-12-09)

Production level: `Turn started` (story, turn number and id, writer, mode, deadline),
`Turn thread created` (turn, thread, private or public), the quick mode feed announcement,
`Writer notified of turn by DM / feed mention`. The DM failure line gained story context.

`NextTurn` used to return a hard-coded status string (`dmMessage`) that `StoryJoin` appended to
the joiner's confirmation. Removed. The facts are in the log lines.

## Plan checklist

**User-facing text** (config_turn.sql). `[mode]` reuses `txtModeQuick/Normal/Slow`.

| Key | Wording |
| --- | --- |
| `txtTurnThreadModeChanged` | 🔄 **This story is now in [mode] mode.**{? This turn ends [turn_end_time].?} [mode_instructions] |
| `txtTurnModeChanged` | 🔄 **[story_title] is now in [mode] mode.**{? Your turn ends [turn_end_time].?} [mode_instructions] [turn_thread_link] |
| `txtModeChangedSlowInstructions` | There's no turn timer now, so take your time and Finalize or Pass when you're ready. |
| `txtModeChangedNormalInstructions` | Keep writing in your turn thread and press Finalize when you're done. |
| `txtModeChangedQuickInstructions` | Copy anything you've drafted and submit it with `/story write [story_id]`. Your turn thread stays open until your turn ends. |
| `txtQuickModeWelcomeSwitched` | ## This story is now in Quick mode / Your turn continues, but entries now go through `/story write [story_id]` instead of this thread. Copy anything you've drafted here into `/story write`.{? Your turn ends [turn_end_full], [turn_end_relative].?} |
| `txtFinalizeQuickMode` | This story is now in Quick mode. Use `/story write [story_id]` to submit your entry. |

Help: `txtHelp5WhatEdit` Story Mode line and `txtHelp5AdminControls` Extend line updated.

**Logging.** Mode change with a live turn (show: true), jobs scheduled (show: false), turn
thread opened (show: true), welcome post edited or missing (show: false), any failed post or
notice (show: true, reaches Hub #logs), Finalize refused on Quick (show: true), plus the turn
start lines above.

**Reuse.** Re-timing from `applyResumeActions`, thread creation from `NextTurn`, writer notices
through `notifyTurnWriter`, story thread posts through `postStoryThreadActivity`, status through
`updateStoryStatusMessage`. No existing mode-change or Finalize-refusal key existed.

**Data.** Migration `031_turn_welcome_message_id.sql`, nullable column, no backfill, no
semicolons in comments. `db/init.sql` updated. Failed migrations run before login and do not
reach Hub #logs, so check the Coolify log after Redeploy.

**Docs and tests.** system_roadmap, config_roadmap, ux_roadmap, INTERNAL.md. New
`test/turnRetime.test.js` (reminder placement, deadline rule, job scheduling, Finalize guard).

**Version.** Proposed 3.15.0 (MINOR): main moved to 3.14.0 with /prompt after this plan said
3.13.0. Behavior writers and admins see, across the turn engine, Save, Finalize, Extend and Resume.

**File sizes.** `_turn.js` 779 to about 650. New `_turnThread.js` (~190) and `_turnRetime.js`
(~170), one job each. `_writeFinalize.js` gains about 10 lines. `_manageTurnActions.js` ~585.

## Decided at build (LeeAnn approved 2026-12-11)

- Out of Slow the deadline is now plus the turn length (same as Resume).
- Extend is disabled on slow mode stories.
- Extend's reminder fix is folded in (free with `scheduleTurnJobs`).
- `txtModeSlow` keeps its emoji, so "🔵 Slow" shows in the notices while Normal and Quick have none.

## Unsaved changes before Resume or Reopen (added 2026-12-11)

Resume and Reopen act on the saved settings and notify the writer immediately, so a mode change
staged but not saved landed after the notices (LeeAnn's catch). With unsaved changes, clicking
either one replaces the panel with `txtManageUnsavedBeforeAction`:
"⚠️ **You have unsaved changes.** [action] uses the saved settings, so save first if you want your
changes in place before resuming the story." Buttons: `btnManageSaveAndAction` "Save and [action]",
`btnManageActionWithoutSaving` "[action] Without Saving", and Cancel (`btnCancel`). Pause is not
held. Close already has its own confirm.

## Writer notice when someone else closes their turn (added 2026-12-11)

Admin Skip, Reassign, writer pause or removal, and story Close used to end a turn and close its
thread with no word to the writer. Now `notifyTurnClosed` sends, by their notification setting:
`txtTurnClosed` "⏹️ **Your turn in [story_title] has been closed.**{? You have unsaved content in
your turn thread. [[Click here]]([turn_thread_link]) to save or delete your work. The thread will
be automatically deleted [delete_time].?}" (LeeAnn's wording). The optional block shows only
when the thread was kept 24 hours for a draft. `replaceTemplateVariables` now treats doubled
brackets inside a block as literal and prints them single (LeeAnn, 2026-12-11). Sent with the first line alone when
there's no draft. Not sent when the writer did it themselves or was swept as a departed member.
