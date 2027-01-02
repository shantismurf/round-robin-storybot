# Internal Changelog

The comprehensive backend record, newest first. See [README.md](README.md) for how this
differs from the Hub posts in `public/` and when each gets written.

**Removed entries must say why.** A rename is a Removed plus an Added, not a Changed, because
the thing you will search for later is the old name.

**Provenance is marked per section and matters:**

- **v3.2.1 and later** — reconstructed 2026-09-22 from git history and the plan files. Commit
  messages are descriptive and version bumps are explicit commits, so the boundaries are firm,
  but anything not visible in a commit message or a plan is absent.
- **v2.0 through v3.1.2** — reconstructed 2026-09-22 from the Hub posts in `public/`, which
  were edited for readability and length. **Not comprehensive.** Treat as the announced
  highlights, not the full record.
- **Before v2.0** — no entry has been written yet, but the source material does exist. Git
  history reaches back to 2025-10-28 ("Initial commit"), roughly 600 commits. **Corrected
  2026-09-25:** this section previously said history began 2026-07-16. It does not — cloud
  sessions clone this repo shallow, which truncates `git log` at about 144 commits without
  warning, and that artifact was mistaken for the repo's real history. Run
  `git fetch --unshallow` before any archaeology here, and check
  `git rev-parse --is-shallow-repository` before concluding anything is absent.

## 3.17.0 — 2027-01-02

One edit panel for everyone, whichever way you open it, with buttons that depend on your rights to
the entry. Writers can delete their own entries and restore what they deleted.
MINOR, approved by LeeAnn 2027-01-02. Plan: `docs/plans/completed/PLAN-edit-panel-redesign.md`.

### Added
- Writers can delete their own entries, after a confirmation, and restore an entry they deleted
  themselves. Only a story admin (server admin, creator, or the story admin role) can restore one
  that a story admin deleted.
- Migration 033: `delete` and `restore` in `story_entry_edit.change_type`. Both show in an entry's
  History and count as an edit in `/story read`, like a move or a writer change. Import Edited Story
  records its deletions and restores the same way.
- **Enter Turn Number** on the entry list goes straight to a turn.
- **Deleted Entries** on the entry list, when there are some to show: all of them for a story admin,
  a writer's own deletions for a writer.
- `story/_editAccess.js`, the one place that decides who may do what to an entry. Rights are read
  again on every click and save.
- `btnEditEnterTurn`, `btnEditDeletedEntries`, `txtEditDeletedEntriesSelect`,
  `txtEditNotCurrentWriter`, `txtEditRestoreNotAllowed`, `txtEditHistoryDeleted`.
- The "Bot added to guild" post in Hub #logs @mentions LeeAnn, so a new install stands out from the
  other log posts. Installs only, not setup saves or uninstalls. `log()` takes `ping: true`, and the
  user id is in `cfgHubLogPingUserId`.

### Changed
- The edit panel is a Components V2 message with a ⋯ overflow menu: Repost to Story Thread (always
  there now, not only after a save), Export for Editing, Import Edited Entry, History, Change Order,
  Change Writer and Delete Entry.
- Delete Entry asks for confirmation. It used to delete on the first click.
- Writers who have left or been removed can no longer edit their entries. Paused writers can.
- Edit in `/story read` opens the panel for one-page entries too. It used to open the text box
  directly, so those had no History, export or import. The page behind still updates after a save,
  and now picks up added or removed pages.
- `/story edit` without a turn number gives story admins every entry in the story, and its story
  suggestions list every story on the server for server admins. Writers no longer see stories
  they've left.
- The entry list holds only live entries.
- discord.js minimum is 14.29.0, the first version that receives overflow menu clicks.
- `story/edit.js` (1,147 lines) is split by job: `_editPanel.js`, `_editAccess.js`,
  `_editEntryActions.js`.
- `txtTurnDeleteEntryConfirmNote`, `txtManageEntryDeleteSuccess`, `txtEditMyEntriesSelect`,
  `lblEditEmbedTitle`, `lblManageEntriesEntryOption`, `lblEditMyEntryOption`, `btnEditNextEntry`
  ("Next Entry →"), `btnRepostEntry` (no emoji), `txtHelp6Edit` and `txtHelp5AdminControls`.
- The **Export All for Editing** message (`txtExportTextInstructions`), the instructions inside the
  exported file (`txtExportTextLegend`) and the Exporting a Story help section (`txtHelp6Export`) say
  how to upload the edited file and who can: the story creator or an admin, from Manage Entries in
  `/story manage`. The in-file line promising a summary of changes is gone, because the confirmation
  shows word counts, not a full diff.

### Removed
- "Delete by turn number" and "restore by entry ID" in `story/_manageTurnActions.js`, with their
  config keys (`btnTurnDeleteEntry`, `btnTurnRestoreEntry`, `btnTurnDeleteEntryConfirm`, both modal
  titles, `lblTurnRestoreEntryId`, `txtTurnRestoreEntryPlaceholder`, both invalid-input messages,
  `txtAdminDeleteEntry*`, `txtAdminRestoreEntry*`). Why: no button led to them, and the delete's
  confirm button had no handler. Enter Turn Number and Deleted Entries do the same jobs.
- "Entry split across pages" on the panel (`lblEditPageSplitNotice`, `txtEditPageSplitInstructions`).
  Why: V2 allows 4,000 characters in a whole message and a page can hold 3,800. The title already
  says which page you are on.
- Repost to Story Thread on the `/story read` page after a save. Why: it is in the ⋯ menu now.
- `txtReadEntryNotFound`. Why: Edit in `/story read` loads the entry from the database, so the
  message about the reading session no longer applies. `txtEditEntryNotFound` covers it.

### Fixed
- `/story edit` refused a story creator who picked someone else's entry, and `/story read` didn't
  show them Edit, though the help page says they can.
- Next Entry dropped the admin buttons and Back to List.
- Turn numbers in the Manage Entries list stopped matching `/story read` after a deletion.
- Text typed in a box for one entry could save over another if a second entry had been opened since.
  The save is refused now.
- Next Entry appears after Change Order moves the last turn earlier.
- Pause, Resume and Reopen wake an archived story or turn thread before renaming, locking or
  unlocking it (`wakeThread` in `story/_turnThread.js`). Discord archives quiet threads and refuses
  those edits (error 50083), so resuming a long-paused story could leave its turn thread locked and
  marked Paused, with no "Story resumed" post in it. Resume also refreshes the welcome post after
  the thread is awake, since that edit is refused too.

## 3.16.5 — 2026-12-23

Writers who leave a story can rejoin it, and writers who are removed can't. Until now both were
refused, and only after filling in the join form.
PATCH, approved by LeeAnn 2026-12-23. Plan: `docs/plans/completed/PLAN-rejoin-after-leaving.md`.

### Added
- `WRITER_STATUS.REMOVED` (3), set when an admin or the story's creator removes a writer.
  Leaving and `/storyadmin sweep` still set `LEFT`. `FORMER_WRITER_STATUSES` covers both, so
  removed writers keep their credit in the status post and the story stays under Closed in
  `/mystory list`. `/story list` shows them "Cannot Join". No migration: nobody had been removed.
- `txtJoinRemoved`, shown to a removed writer who clicks Join.
- A story reopened with no active writers adds whoever reopened it as a writer and gives them the
  turn (`addReopenerIfEmpty`, `story/_managePauseResume.js`). Before, no turn started and the
  story sat idle even after someone joined. It also clears a Next Writer pinned before everyone left.

### Fixed
- `StoryJoin` refused anyone with an existing `story_writer` row. A writer who left now gets that
  row back as Active with the settings from the form and a new `joined_at`, so a returning creator
  doesn't take the role back from whoever has it.
- Join checks whether you are already in the story first, before closed, joins off or full, so
  someone in a full story isn't told it's full (`joinRefusalMessage`, `story/_metadata.js`).
  Paused and removed writers hear it here too, not after the form. `txtAlreadyJoined` adds how to
  resume for a paused writer (`{?[paused] ...?}`).
- A new or returning writer's `writer_order` is the story's highest plus one. The active writer
  count plus one repeated a number once anyone had left, which made Fixed order ambiguous.

### Changed
- `txtAdminMUPauseConfirmDesc` points to `/mystory manage`. It named `/mystory resume`, which
  doesn't exist.
- `txtLeaveConfirm`, `txtAdminMURemoveConfirmDesc`, `txtHelp2ManageParticipation` and
  `txtHelp8ManageUser` say who can rejoin.
- `departWriter` logs every departure at production level, with who did it.

### Removed
- `txtWriterStatusPaused`. Why: no code used it, and `txtAlreadyJoined` now covers paused writers.

## 3.16.4 — 2026-12-23

The starter story waits for its first joiner, finished turn threads close a little sooner, and
three small fixes to joining, the new story announcement and `/storyadmin`.
PATCH, approved by LeeAnn 2026-12-23.

### Added
- `story/_threadMessages.js`: `fetchWriterMessages` (all of a writer's posts in a thread, oldest
  first) and `hasWriterMessages` (is there a draft, stops at the first match). Both read a thread
  in batches of 100 until it is finished.

### Changed
- Finished turn threads are deleted 45 seconds after the turn ends, down from 60
  (`THREAD_CLOSE_DELAY_MS`, `story/_turn.js`). LeeAnn saw the countdown sit still in the live
  test: Discord's relative timestamp did not visibly update at a 1-minute interval (LeeAnn,
  2026-12-23).
- Guided starter story is now an invitation (LeeAnn, 2026-12-17, a refinement of
  3.16.2). The setup admin is no longer joined as a writer automatically. The starter story is
  created delayed with the stranger as its only writer (`delayWriters: 2`), so the status post
  reads Delayed. The opening posts Turn 1, the stranger's entry (new ending written by LeeAnn:
  the quill invites the reader to join) and a purple invite embed (`txtStarterStoryInvite`)
  with the existing Join button. The first person to join activates the story and runs the
  tutorial: `StoryJoin` pins the stranger as next writer, starts the joiner's turn with its
  announcement deferred, and `handleJoinConfirm` posts the join line, the Turn 2 line, then the
  stranger's sign-up sheet and tips (`postStrangerStays`, new in `story/_strangerTurn.js`).
  Why: the burst of messages and the automatic turn thread at setup overwhelmed the admin.
- Starter story title is now "The Fellowship of the Pen (tutorial)" (`txtStarterStoryTitle`), so
  members browsing stories can tell it is the tutorial before they join.
- The feed's new story announcement links the story title to the story thread
  (`txtStoryFeedCreatedTitle`, new `[story_thread_link]` token). The wording is unchanged. Before
  this the post had a Join button but no way to open the story.

### Fixed
- Clicking Join on a story you are already in replied "✅ Joined", which read like a success.
  `validateJoinEligibility` returned the `/story list` status label (`txtMemberStatusJoined`); it
  now returns `txtAlreadyJoined`, reworded to "You've already joined this story!".
- Finalize dropped the start of an entry when the turn thread held more than 100 messages,
  because it fetched one batch of 100 (`story/_writeFinalize.js`: preview, confirm and save).
- The draft check at turn end (`endTurnThread`) and on the Skip button (`handleSkipTurn`) looked
  at only the newest 50 messages, so an older draft could miss its 24-hour hold. Fable Audit 1.23.
  Both fetch fixes merged after 3.16.5 (PR #129) but count as part of this version (LeeAnn,
  2026-12-23).
- A writer set as Next Writer who then paused, left or was removed still got the next turn.
  `PickNextWriter` now checks that they are active and otherwise picks by the story's order.
  Leaving or being removed also clears the setting (`departWriter`). A paused writer keeps it and
  gets the turn if they resume before the turn changes.
- The status post and `/story timeleft` no longer show a Next Writer who isn't active.
- Reassign refuses when the previous writer isn't active, with `txtAdminKickNotWriter`. It used to
  give them the turn.
  Merged after 3.16.5 (PR #130), also counted here.
- The `/mystory catchup` intro counted pages as turns, so any turn over 4,000 characters inflated
  the number. It now counts finalized turns, and leaves the reader's own last turn out of "since
  your last turn" (that turn is still shown).
- The same intro told a writer partway through their first turn "you haven't had a turn yet". They
  now see "you haven't finalized your turn yet" (`txtCatchupIntroMidTurn`). Anyone else with no
  finalized turn still gets `txtCatchupIntroNoTurns`.
  Merged after 3.16.5, also counted here (LeeAnn, 2026-12-23).

### Removed
- `/storyadmin faqsync`, with its three reply strings (`txtHelpFaqSyncSuccess`,
  `txtHelpFaqSyncNoThreads`, `txtHelpFaqSyncPartial`). Why: `deploy.js` already syncs the Hub FAQ
  posts whenever the help text changes, so nobody needs to run it by hand.

## 3.16.3 — 2026-12-20

The turn thread welcome post names the writer, and finished turn threads close after a
1-minute countdown instead of vanishing. Other writers are added to a new turn thread and get
the welcome popup, and "Welcome to your turn thread" read as if it were their turn. Deleting
the finished thread on the spot also jumped the writer into the next one.
PATCH, approved by LeeAnn 2026-12-20.

### Changed

- `txtNormalModeWelcome`, `txtNormalModeWelcomeNoMedia`, `txtSlowModeWelcome` and
  `txtSlowModeWelcomeNoMedia` now open "Welcome to [writer_name]'s turn thread for ...".
  `buildWelcomePost` (story/_turnThread.js) passes `writer_name` from the writer's display name,
  the same source the story thread's "[writer_name]'s turn" posts use. The post is an embed,
  so the name never pings.
- Finished turn threads are no longer deleted the instant a turn ends. Deleting the thread a
  writer is reading made the Discord app (seen on Android) jump them into the next writer's new
  thread. `endTurnThread` now locks and archives the thread, posts `txtThreadScheduledDelete`
  as a live countdown, and deletes it after 1 minute (in-process timer, with a `threadDelete`
  job at 2 minutes as backup across a restart). Threads holding an unsaved draft keep the 24h
  hold and Delete Now button. `txtThreadScheduledDelete` now goes through
  `replaceTemplateVariables` instead of `.replace()`.
- Finalize now closes its thread through `endTurnThread` (new `entrySaved` option skips the
  draft check) instead of deleting it directly, so every path disposes of threads the same way.
  Pass > Delete (`forceDelete`) gets the same 1-minute countdown.
- Every path now opens the next turn before closing the old thread: turn timeout
  (job-runner.js), admin Skip/Reassign (`skipActiveTurn` no longer touches the thread; the
  caller calls `endTurnThread` after `NextTurn`), writer pause from `/mystory manage`, admin
  pause, and writer removal/leave (`departWriter`). Finalize, Pass and Quick-mode confirm
  already did. The turn-closed notice to the writer moves after the new turn too.

## 3.16.2 — 2026-12-16

Tutorial fixes from LeeAnn's first live run of the guided starter story, plus turn threads that
show up in writers' channel lists. PATCH, approved by LeeAnn 2026-12-16.

### Fixed
- Turn threads: the writer is now always added to their own turn thread. Public threads never
  added them, so the thread didn't show in their channel list (found by LeeAnn, 2026-12-16).
- Starter story pen grab: the sign-up sheet showed the admin's turn as "31" after the
  stranger's Turn 3. The turn number came back from the database as a string, so "3" + 1 was
  joined as text. Now converted to a number first (found by LeeAnn, 2026-12-16).
- Starter story tips: second lines no longer show at a different size from the first (PR 120
  gave every line `-#`; superseded below, where every tip went to normal size). Dropped the
  redundant "The stranger has a bit more to show you" line from txtStarterStoryStaysTips.

### Changed
- Public turn threads (story and writer both public) now also add every other active writer in
  the story, so it shows in their channel list (LeeAnn, 2026-12-16). Help text updated:
  txtHelp1TurnThreadPrivacy and txtHelp3TurnPrivacy Public lines (wording approved 2026-12-16).
- Starter story: field, button and option names in the tips and the stranger's entries are now
  italic instead of bold, which LeeAnn found distracting (2026-12-15). *Ground Rules* and *Read*
  in the opening entry are now marked too. The stranger's two bold quoted lines stay bold.
- Starter story: the stranger's pass nudge posts in the feed channel instead of the story
  thread, since that is where the admin lands after Pass deletes their turn thread (2026-12-16).
- Starter story: the "When you're ready, press Continue" line is a purple embed (with the button)
  instead of small text, like the stranger's other messages (2026-12-16).
- Starter story: the "The stranger just edited your entry!" tip is plain text at normal size,
  not small text (2026-12-16).
- Starter story: every tip is normal-size text now, not `-#` small text (the stays, edit,
  pen-grab and help-line tips), and every tip has a blank line between paragraphs (2026-12-16).
- Starter story: the admin's new turn thread is linked whenever the stranger sends them back to
  it. The pen-grab tip opens with the link, and the pass nudge is followed by it. New key
  `txtStarterStoryTurnThreadLink` (2026-12-16).
- Starter story: Turn 5's feed-channel link has its own wording (`txtStarterStoryFeedLinkLast`),
  so the two links don't read the same (LeeAnn, 2026-12-16).
- Starter story: the stranger's Turn 3 entry lands 25 seconds after Continue, on an in-process
  timer. It used to wait for the once-a-minute job poll (30 to 90 seconds, too long). The
  `starterStrangerTurn` job stays as a backup 2 minutes out in case of a restart (2026-12-16).
- txtStarterStoryTurn3: the stranger points at the Scene Break Divider before reacting to it,
  LeeAnn's reorder for readers new to the system (2026-12-16). Turn 3's wording: "playful,
  exaggerated frown", "There are a few ways to mend your work.", the friends/Hub reorder.
- txtStarterStoryTurn5: the stranger visibly crosses the room to the pinboard, "peek behind the
  curtain" replaces an American idiom, and "(*Metadata*)" names the tab (2026-12-16).

---

## 3.16.1 — 2026-12-15

Guided starter story: the stranger stays and walks the admin who ran setup through a few turns.
PATCH, approved by LeeAnn 2026-12-15.
Wording is her approved script. See docs/plans/PLAN-guided-starter-story.md.

### Added
- story/_starterTutorial.js: the tutorial's state, read from existing data (no migration).
- story/_strangerTurn.js: the stranger's turns (no turn thread, no timer), the admin-only
  Continue button (`story_starter_continue_<storyId>`), the sleight of hand (a `[[break]]` line
  edited onto the admin's latest entry, saved in its History), the pen grab, and the goodbye.
- Job type `starterStrangerTurn`: the stranger's Turn 3 entry, 30 seconds after Continue.
- 17 config keys in config_onboarding.sql (cfgStarterStoryDivider, txtStarterStorySignUpSheet,
  Stays, StaysTips, PassFirst, PassAgain, FeedLink, Continue, btnStarterStoryContinue,
  ContinueNotYours, Sleight, SleightTips, Turn3, PenGrab, PenGrabTips, Turn5).
- test/starterTutorial.test.js.
- Install welcome (story/_installWelcome.js, LeeAnn 2026-12-15): on GuildCreate the bot posts
  `txtWelcomeOnInstall` once, in the System Messages Channel, else the first text channel it can
  post in, else a DM to the owner. Skipped for a server already set up (reinstall). The Day 1
  reminder still goes out.

### Changed
- Starter story creation: the stranger no longer leaves at once. It pins itself as Next Writer
  and posts its sign-up sheet and tips after the Turn 2 line. The story gets a Scene Break
  Divider. The exit embed and help line now post after the stranger's Turn 5.
- PickNextWriter: while a starter story's stranger is active, the pen only moves between the
  stranger and the admin who ran setup. The check rides on the existing first query.
- NextTurn hands a turn whose writer is the bot to `playStrangerTurn`.
- `checkIsCreator`, `/story close` and the status post's creator star skip the bot's id, so the
  admin is the creator while the stranger is in the story. `/story close` now uses
  `checkIsCreator` instead of its own copy of the query.
- Starter story text rewritten from the script: txtStarterStoryEntry (field names in
  parentheses), txtStarterStoryStrangerLeaves, txtStarterStoryHelpLine (Hub link moved to
  txtStarterStoryPenGrabTips).

### Removed
- `maybeCreateStarterStory`: renamed `createStarterStory`, since every first setup now runs it
  and the "maybe" no longer describes it.

---

## 3.16.0 — 2026-12-13

Plot bunnies: a per-server list of story ideas. MINOR, approved by LeeAnn 2026-12-12. All
wording approved 2026-12-13. See docs/plans/completed/PLAN-plot-bunnies.md.

### Added
- `/bunny` (commands/bunny.js): private panel listing the server's open plot bunnies (8 per
  page), with Add a Bunny, an Edit select menu (own bunnies, or any for Story Admins) and a
  Start a story select menu that opens the `/story add` panel with the bunny in the Summary.
- "Save as plot bunny" message context menu (commands/bunnySave.js): prefills the message link,
  then shows the panel with the new bunny.
- story/_plotBunny.js: validation, permissions, data access and panel/modal builders.
- Migration 032: `plot_bunny` table. A bunny leaves the list once its story is created
  (`story_id` set, row kept). `added_by_name` keeps the adder's name if they leave.
- db/config_files/config_bunny.sql (22 keys), generic `txtDeleteQuestionMark` and
  `btnConfirmDelete` in config_system.sql, help keys `lblHelp3PlotBunnies`/`txtHelp3PlotBunnies`.
- index.js routes message context menu commands.

### Changed
- `handleAddStory` takes an optional prefill (summary, bunnyId) and marks the bunny used after
  the story is created.
- Tag delete confirmation uses `btnConfirmDelete`.
- `txtHelp7StoryCommands` lists `/bunny`.
- Help wording (LeeAnn's review of 3.15.0): `txtHelp5WhatEdit` Story Mode line and
  `txtHelp5AdminControls` Extend line reworded.

### Removed
- `btnTagDeleteConfirm`: replaced by the generic `btnConfirmDelete` (one key per simple
  phrase). Run `node helper/cleanup.js --apply` after deploy.

---

## 3.15.0 — 2026-12-11

Turn sync on story mode change (PR #117). MINOR, approved by LeeAnn 2026-12-11. See
docs/plans/completed/PLAN-turn-sync-on-mode-change.md.

### Added
- **A story mode change reaches the running turn** (`applyModeChange`, new `story/_turnRetime.js`).
  Moving to or from Slow resets the deadline (none in Slow, now + turn length out of it). Normal
  to Quick and back keeps it. Timer jobs are rescheduled for the new mode, the turn thread's
  welcome post is edited in place, a switch out of Quick opens a turn thread, and the turn thread
  (or story thread) and the writer get `txtTurnThreadModeChanged` / `txtTurnModeChanged`.
- **`turn.welcome_message_id`** (migration 031): the welcome post's id, so it can be edited.
  NULL for quick turns and turns started before this release, which fall back to the notice.
- **Turn start log lines at production level:** `Turn started`, `Turn thread created`, the quick
  mode feed announcement, and `Writer notified of turn by DM / feed mention`. A successful turn
  start used to log nothing outside test mode.
- **Unsaved changes prompt before Resume or Reopen** on `/story manage`. Both act on the saved
  settings and notify the writer at once, so a staged mode change would land after the notices.
  With unsaved changes the panel shows `txtManageUnsavedBeforeAction` with Save and [action]
  (saves, then acts), [action] Without Saving, and Cancel. Pause goes ahead, since it notifies
  nobody (`runImmediateStatusAction`, `buildUnsavedBeforeActionPrompt` in `story/manage.js`).
- **Writer notice when someone else closes their turn** (`notifyTurnClosed` in
  `story/_writerNotice.js`): admin Skip, Reassign, writer pause or removal, and story Close.
  `txtTurnClosed`, whose optional block adds the thread link and delete time when the thread
  was kept 24 hours for a draft. No notice when the writer did it themselves.
  `endTurnThread` now returns the scheduled delete time (or null), and `skipActiveTurn` returns
  `{ threadDeleteAt }`. Writers removed by the departed-member sweep get no notice.
- **`replaceTemplateVariables`: doubled brackets inside a `{?...?}` block are literal**, so a
  markdown link can sit in optional text: `{? [[Click here]]([turn_thread_link])?}` prints
  `[Click here](...)` when kept and doesn't count as a missing token. Outside a block `[[...]]`
  is unchanged (help text shows `[[break]]` as-is). Documented in CLAUDE.md and CONTRIBUTING.md.
- **`replaceTemplateVariables`: a `{?...?}` block ends at the first `?}`**, so a plain question
  mark inside one works. It used to stop at any `?`, leaving such a block's markers printed
  literally. No existing config block changes (checked every config file against both patterns).
- Config keys `txtTurnClosed`, `txtManageUnsavedBeforeAction`, `btnManageSaveAndAction`, `btnManageActionWithoutSaving`,
  `txtTurnThreadModeChanged`, `txtTurnModeChanged`, `txtModeChangedSlowInstructions`,
  `txtModeChangedNormalInstructions`, `txtModeChangedQuickInstructions`,
  `txtQuickModeWelcomeSwitched`, `txtFinalizeQuickMode`.

### Changed
- **One home for a turn's timer jobs** (`scheduleTurnJobs`), used by NextTurn, Resume, Extend and
  a mode change. The reminder is placed the same distance before the deadline, so Extend now
  moves the reminder as well as the timeout.
- **Turn thread code moved to `story/_turnThread.js`**: `buildWelcomePost`, `postWelcomeMessage`,
  `openTurnThread`, `refreshWelcomePost`, `loadActiveTurnContext`. `story/_turn.js` drops from
  779 to about 650 lines.
- **Resume re-times the turn from the saved mode and turn length**, not the manage panel's state,
  which could hold an unsaved staged change. It also refreshes the welcome post's deadline, and
  Extend does too.
- **Extend is disabled on slow mode stories.** It gave a slow turn a deadline and a timeout.
- Help: `txtHelp5WhatEdit` (Story Mode line) and `txtHelp5AdminControls` (Extend line) say how a
  mode change and Extend behave.

### Removed
- `NextTurn`'s `dmMessage` return value. `StoryJoin` appended it to the joiner's confirmation,
  which showed hard-coded English ("Normal mode thread created and notification sent") to
  users. The same facts are now production log lines.

### Fixed
- **Switching a story to Slow left the turn's timeout running**, so the "slow" turn still timed
  out at its old deadline, and the status post kept showing the end time.
- **Switching out of Slow left the turn with no deadline**, so it never timed out.
- **Switching out of Quick stranded the writer** (no turn thread, `/story write` refused).
- **Finalize still worked after a switch to Quick.** It now refuses with `txtFinalizeQuickMode`.
- A quick entry confirmed on a turn that switched to Quick mid-turn now closes the leftover turn
  thread (`confirmEntry` calls `endTurnThread`). Story Close (`close.js`, `_manageClose.js`) now
  cleans up any turn thread, not only on normal and slow stories, for the same reason.


### Also in this release
Landed on main after 3.14.0 under Unreleased, with no bump of their own (cleanup.js and FFF
prompt fixes, PRs #113 to #116).

#### Fixed
- `node helper/cleanup.js` failed unless it was run from the project root: `sync-config.js` looked
  for `./db/config_files` relative to the working directory. The config and prompt file folders
  are now resolved from the scripts' own location (`sync-config.js`, `sync-prompts.js`).
- **The weekly FFF fetch read only the newest 20 posts.** FFF reblogs many writers' entries a
  week and reblogs are skipped, so the first live run found "20 posts but no prompts", and a busy
  week could push a prompt past post 20 and miss it for good. It now pages back (20 a page) until
  it reaches a prompt number already in `prompt_library`, at most 5 pages (`readPostsUntilKnown`).
- **FFF prompt list cleanup** (no bump, LeeAnn: it all makes the 3.14.0 data consistent). Checked
  against FFF's own previousprompts page (titles for #1 to #123):
  - 58 prompts that page lists but the fetch never found are added, credited The FFF Collective,
    linked to the previousprompts page (most lived on FFF's old, defunct blog): #1 to #29, the gaps
    between #36 and #98, 50(1) to 50(4) and 100.1 to 100.4. #152 Fairytale Ending (by @pale-horse-writing) added from
    LeeAnn's find: it was posted from a mod's own blog (stories-by-rie) while FFF's blog was down,
    so the prompt test now accepts any tumblr.com link. 391 FFF prompts in all.
  - Four "Masterlist" titles (the fetch read the round-up post, not the prompt) get their real
    titles and prompt links from LeeAnn: #79 On My Way Home, #81 Turn Back Time, #84 Secret
    Paradise, #143 As Good As There. #35 was FFF's call for participation, now Locked In.
  - Every prompt before #145 is credited The FFF Collective (LeeAnn's rule: FFF named no
    contributors before then). #71, #72 and #96 had picked up the first responder's @name from a
    masterlist.
  - #254 typo Horzion Line fixed to Horizon Line.

#### Changed
- **`prompt_library.source_number` is text** (migration 030), so FFF's specials keep their own
  label: 50(1), 100.3. The old row 100 is relabelled 100.5. The sync takes numbers as text
  (`1`, `50(1)`, `100.3`), the fetch parser keeps the suffix, a special counts as new even when
  its whole number is stored, and the "newest we have" check casts to a number
  (`fffNumberValue`, `compareFffNumbers`).
- **/prompt title-cases every prompt but dialogue for display** (`titleCasePrompt` in
  `story/_prompt.js`): little words stay lowercase unless first or last. The files and table keep
  the text as written. FFF titles came in mixed case and our long phrases are stored lowercase.
- **`helper/cleanup.js` builds its own delete list.** It used to delete a hand-kept ORPHAN_KEYS
  list that had to be updated after every key removal. It now deletes exactly what the config
  sync reports as "in DB not found in the config files", through a shared `findConfigOrphans()`
  in `sync-config.js` (the sync's `SETUP_ONLY_KEYS` list is exported too). Setup and runtime keys
  and each server's own cfg settings are never touched. A plain run is now a dry run that lists
  what it would delete; `--apply` deletes. It refuses to run if no config file entries are found.

#### Removed
- `ORPHAN_KEYS` in `helper/cleanup.js` and `findKeysInConfigFiles()` in `sync-config.js`: the
  hand-kept list is replaced by the sync's own orphan check, and the safety check guarded that
  list only.

---

## 3.14.0 — 2026-12-09

Provenance: written alongside the work. Plan: `docs/plans/completed/PLAN-prompt.md`.

### Added
- **`/prompt`, a random writing prompt.** Public embed, works in any channel or thread and
  before setup (exempt from the setup gate). Optional `type`: Short, Long, Dialog or FFF. No
  repeats per server and type until 25 others have come up (or half a small pool), kept in
  memory. Long picks Flash Fiction Friday or our own list 50/50 before picking a prompt, so FFF's
  larger list doesn't drown ours out. `commands/prompt.js`, `story/_prompt.js`.
- **Try again button** on every prompt (`btnPromptTryAgain`). The asker rerolls in place with
  the same filter; anyone else gets their own prompt in a new message.
- **Flash Fiction Friday prompts, credited.** Each shows its number, author and a link to the
  original post (`txtPromptFffCredit`). Our own show `txtPromptTypeLine` ("Prompt Type: Short").
- **`prompt_library` table** (migration 029) and **prompt sync** (`sync-prompts.js`), a deploy
  step after config sync. `db/prompt_files/fff.json` (332 FFF prompts) and `storybot.json` (315
  short, 166 long, 68 dialog) are the source of truth, synced like config: files win, table-only
  rows reported and left alone. A failed sync is logged and startup carries on.
- **Weekly `fffPromptFetch` job** (`story/_fffFetch.js`): reads FFF's newest 20 Tumblr posts
  with the new `tumblrApiKey` in config.json, adds new prompt numbers hidden, and posts each to
  Hub #logs with Approve / Reject for the Hub owner (`txtPromptApproveNotAllowed` for anyone
  else). Parsing ported from LeeAnn's `fetch-fff-clean.mjs`. First run 10 minutes after startup.
- **`cfgBrandColor`** (#B71F1F, the bot's red) and **`cfgWarningColor`** (#FF6B6B), read through
  a new `configColor()` helper in `utilities.js` that logs and leaves the border unset when a
  colour is missing.
- One sentence about `/prompt` in `txtHelpOverviewWriting`.

### Changed
- Ground Rules embeds and the Closed status colour use `cfgBrandColor` (Ground Rules was #ED4245).
- Restore-version confirm, delete-entry confirm, edit-file and import conflict warnings and the
  tag-delete confirm use `cfgWarningColor`. The tag-delete confirm moves from #ED4245 to #FF6B6B.
- The restore-version confirm fetches its own keys instead of reading `state.editCfg`, and uses
  the generic `btnCancel`.
- `deploy.js` step headers renumbered for the new prompt sync step (1 to 5 of 5).

### Removed
- `cfgGroundRulesColor`: replaced by the generic `cfgBrandColor`, which is also used by /prompt
  and closed stories.
- `btnTagApprove`, `btnTagReject`, `txtTagStatus`: renamed `btnApprove`, `btnReject`,
  `txtReviewStatus` so the new-prompt approval post can share them with tag review.
- `btnEditRestoreCancel`: duplicated the generic `btnCancel`.
- The hard-coded English fallbacks (`?? 'Confirm Restore'` and three more) in
  `story/_editHistory.js`'s restore confirm. All four keys exist, and a missing one now logs.
- All five retired keys were on `helper/cleanup.js`'s ORPHAN_KEYS list (since replaced, see Unreleased).

---

## 3.12.2 — 2026-12-03

Provenance: written alongside the work. Absorbs the Unreleased items below it.

### Added
- **Extending a turn is announced.** Admin Extend used to tell only the admin (and refresh the
  pinned status post), so the writer never heard and the welcome post in the turn thread kept
  the old deadline. It now posts `txtTurnThreadExtended` to the turn thread (the story thread
  for quick mode, which has no turn thread) and sends the writer `txtTurnExtended` through
  their notification preference. LeeAnn chose a new post over editing the welcome post: no
  message id to store, and it works on turns the old bot started.
- **Resuming a story is announced in the story thread.** `txtStoryThreadResumed` posts in every
  mode. The end time sits in an optional `{?...?}` block that slow mode drops, since a slow turn
  has no deadline (LeeAnn, 2026-12-08). Quick mode stories had no visible sign at all that a
  turn was live again; for them the line also carries the `/story write` instruction through an
  optional `{?...?}` block, filled only when `story_id` is passed.
- `story/_writerNotice.js` `notifyTurnWriter()` -- the DM-or-mention send with DM-failure
  fallback, lifted out of `applyResumeActions` so Resume and Extend share it.

### Changed
- **Orphan cleanup is back on.** `ORPHAN_CLEANUP_PAUSED` in `utilities.js` is `false` again (paused
  2026-11-13 for the bot application move). A server the bot isn't in has its open stories closed
  and jobs cancelled, at startup, on GuildDelete, or when a job hits Unknown Guild.
- **Reinvite links point at the new application (1575977902590267527).** The previous one,
  1570551318202949743, was deleted by accident 2026-11-27. Updated in `broadcast.js` and
  `helper/adminmsg.js`. The archived Hub post in `public/` keeps the old link as sent.
- **Config orphan report skips per-server settings.** sync-config's "in DB not found in the
  config files" note no longer lists `cfg` rows saved for a guild other than 1 (`cfgGroundRules`,
  `cfgRatingsFilter`, `cfgStarterStoryId` showed up once per server). Leftover `cfg` rows on the
  guild 1 default are still listed.
- **`helper/cleanup.js` won't delete a live key.** It reads `db/config_files/*.sql` first and skips,
  by name, any listed key still declared there. 28 unused keys added to `ORPHAN_KEYS`.
- `applyResumeActions` fills its config text with `replaceTemplateVariables` instead of chained
  `.replace()` (story thread title, turn thread title, `txtTurnResumed`).
- **"Started", "Updated" and "Closed" are generic keys now.** The status post and the export
  share `txtStarted` and `txtUpdated` (new, in `config_system.sql`), and the status post's Closed
  field uses the existing `txtClosed`. No wording changes.
- **The name is spelled "StoryBot" everywhere** (LeeAnn, 2026-12-03). Help and setup text said
  "Storybot" in 11 places and "storybot" once: `txtHelpTocIntro`, `txtHelpOverviewWriting`,
  `txtHelpOverviewFaqIntro`, `txtHelpWritingThreadFeatures`, `txtHelp6Export`, `txtHelp8Setup`,
  `txtHelp8SetupChannels`, `lblHelp8HubAnnouncements`, `txtSetupRequiredAdmin`,
  `txtSetupChannelsPermissionNote` and `lblSetupChangelog`. Also `helper/adminmsg.js`,
  `INSTALL.md` and two plan docs. Posted Hub changelogs (`public/`, `broadcast.js`) stay as sent.
- **Export scene breaks fall back to symbol fonts.** The `#workskin .scene-break` rule in the
  HTML export (`story/export.js`) now sets `font-family: Georgia, "Segoe UI Symbol",
  "Apple Symbols", "Noto Music", "Noto Sans Symbols 2", Symbola, serif` so dividers like a
  fermata render on readers' devices and in AO3 work skins (LeeAnn, 2026-12-06). No bump.

### Fixed
- **Turn thread title after Resume.** The chained `.replace()` left the title's optional
  `{? ([status])?}` block in the thread name as literal text. `replaceTemplateVariables` strips it.
- **Import summary keeps its turn numbers.** `txtImportStoryRow` and `txtImportStoryRowRemoved`
  started with `[turn_number]. `, which Discord renders as an ordered list and renumbers from 1.
  They now start with `Turn [turn_number] · `.

### Removed
- `lblStatusStarted`, `txtStatusFooterUpdated` (added in 3.12.1), `txtExportLblStarted`,
  `txtExportUpdatedLabel` and `lblStatusClosed` -- each duplicated a simple word that now has
  one generic key (CLAUDE.md "Reuse before you write"). Their DB rows are left behind unused,
  since config sync does not delete keys.

Open and deliberately not in 3.10.0 or 3.10.1: the emoji on the remaining 44 button labels,
which stay as they are until there is a style plan -- see the `Create style_roadmap.md` section
of `docs/TODO.md`.

## 3.12.1 — 2026-11-26

Provenance: written alongside the work.

### Added
- **Status post shows when the story started.** A `Started` field (`lblStatusStarted`, from
  `story.created_at`) sits on the last row, with `Closed` beside it once a story is closed.
  Hidden while a story is Delayed, since `created_at` is not its start and the Status box
  already says when it starts.
- **Status post footer is labelled.** The bare update timestamp now reads "Updated • <time>"
  (`txtStatusFooterUpdated`).

### Changed
- The Closed field's date is built with `discordTimestamp()` instead of an inline `<t:...:D>`.

## 3.12.0 — 2026-11-25

Provenance: written alongside the work. Plan: [PLAN-stored-word-counts.md](../plans/PLAN-stored-word-counts.md).

### Added
- **Each entry stores its own word count** (migration 028, `story_entry.word_count INT NULL`).
  Word counts were worked out in 12 places, four different ways, so the status post,
  `/story read`, `/mystory list` and the roundup could show different numbers for the same
  story. Now the count is taken once, when the text is saved, and every total is a sum of the
  column. NULL means "not counted yet".
- **Startup backfill** (`backfillEntryWordCounts()` in `story/_entryContent.js`), run in the
  `ClientReady` handler in `index.js` rather than in `deploy.js`, because anything deploy.js logs
  happens before login and never reaches Hub #logs. It counts NULL rows in batches of 500 and
  posts its summary to Hub #logs. It runs on every start and does nothing once every row has a
  count, so it also repairs any row a future bug leaves uncounted. It counts every entry status,
  so a restored entry already has its number.
- **`story/_entryContent.js`, the one place entry text is written.** `insertEntry()` and
  `updateEntryContent()` save the text with its count (and, for edits, the history copy in
  `story_entry_edit`). All 8 save paths use them: finalize, quick mode's first save and its
  rewrite, edit save, version restore, the file round trip, story import and the starter story.
  `getStoryWordCount()` and `sumStoredWords()` give totals. Writing `INSERT INTO story_entry` or
  `UPDATE story_entry SET content` anywhere else would leave that entry out of every total.
- **Story total on story thread posts.** The last message of each posted entry now ends with
  the story's word total, read after the save commits.
- Config: `lblEntryFooterStory` (the Story half of the footer), `lblEntryAuthor` (the thread
  post's author line, which was hardcoded in 5 files), `txtEntryEditedMark`, `txtEntryEditedBy`
  (was a hardcoded line in `buildEntryEmbed`), `txtPreviewExpiresLine` (was a hardcoded
  "⏰ Expires:" in the quick mode reminder DM, now shared with the preview's stats field).

### Changed
- **One word counter, AO3's rules** (`story/_wordCount.js` `countWords()`, ported from ficfeed's
  `commands/wordcount.js`). Runs of letters, digits and marks are words, each Chinese, Japanese
  or Thai character counts as one, apostrophes and hyphens join words, `--` is a dash. Image
  links are dropped (captions kept) and `[[break]]` lines are skipped. A translation tooltip
  counts both its halves, as AO3 counts the HTML it becomes. Replaces three drifting formulas
  and the SQL space-counting estimates.
- **One footer everywhere an entry is shown** (`buildEntryFooter()` in `story/_entryRenderer.js`,
  `lblEntryFooter`): `/story read`, the finalize and quick previews and story thread posts, e.g.
  "Turn 5 · Ana · Entry: part 2 of 2, 512 total words · Story: page 14 of 20, 9,800 total words".
  "Part" is a piece of one entry and shows only when an entry is split. "Page" is a screen of the
  whole story and shows only in `/story read`. Previews show the real turn number. Every thread
  post goes through `postEntryToThread()`.
- The quick preview's stats field is now the character count plus the expiry line
  (`txtEntryStatsTemplate` keeps only `Characters: [char_count]/4000`). The words moved to the
  footer.
- Totals read the stored column: status post, `/story read`, both exports, close stats and the
  feed post, `/mystory list` (mine and total), the Manage Entries list and the weekly roundup.
  The "~" before the roundup's word count is gone, since the number is now exact.
- An open `/story read` session updates its totals after an edit by the change in words, not by
  recounting the story.

### Fixed
- **Admin Skip and Reassign no longer delete the turn thread outright** (2026-11-23).
  `skipActiveTurn()` deleted the thread at once, so a writer's draft was lost. LeeAnn lost an
  entry this way. It now uses `endTurnThread()` like
  Pass, writer Skip and timeout: a thread with the writer's messages is kept 24 hours with a
  Delete Now button, an empty one is deleted.

### Internal (from Unreleased, no user-facing change)
- `helper/adminmsg.js` never messages LeeAnn or geodebreaker (George, a test server owner): an `EXCLUDE_IDS` set filters both the printed owner list and `--send` (2026-11-19, no bump, helper only).
- **A new server's first 30 minutes of logs are posted to Hub #logs** (LeeAnn, 2026-11-19, no
  bump: internal). She reads a new server's first minutes to see how an admin finds their way,
  and Coolify drops runtime logs on every Redeploy. New `logCapture.js`. When the bot joins a
  server, every production log line naming it (by name or id) is collected, then posted as one
  code block, or a .txt attachment when long. Kept in memory, so a restart mid-window loses it.

## 3.11.1 — 2026-11-22

Provenance: written alongside the work.

### Fixed
- **Status posts written by the old bot are replaced, not left stale** (2026-11-22, reported by
  LeeAnn the morning after the bot application move). A bot can only edit its own messages, so
  `updateStoryStatusMessage()` fetched the old bot's post, failed to edit it, and logged an error
  every time. It now posts and pins a fresh status post, unpins the old one, and skips the creator
  tip, which that story already had. Earlier notes said these would self-heal by reposting. They
  didn't, because the fetch succeeds and only the edit fails.

## 3.11.0 — 2026-11-19

Provenance: written alongside the work.

### Added
- **Starter story on the first `/storyadmin setup` save.** A Slow-mode story with reminders off,
  opened by a made-up stranger, The Hooded Stranger, whose entry (written by LeeAnn) is Turn 1.
  The admin who saved setup gets Turn 2, then the stranger leaves the story with an exit line
  inviting them to take up the pen or delete it. Ground Rules preselected when the server still
  has them. Prompted by the NEO MIRACLE tester (2026-11-17), who uninstalled after a solo turn
  timed out. New modules `story/_starterStory.js`, `story/_starterOpening.js`. Six config keys
  in `config_onboarding.sql`, plus the per-guild marker row `cfgStarterStoryId` that keeps it
  from ever being created twice. New `guild_event` type `starter_story_created`.
  See `docs/plans/PLAN-starter-story.md`.
- **Every new story posts the creator's join line** in its story thread. Before, only the Join
  button posted one, so creators never got a line.

### Changed
- **Round Robin is the default turn order for new stories.** It was Random. Defaults now live in
  `story/_storyDefaults.js`, shared by `/story add` and the starter story. Existing stories keep
  their order.
- **The feed's "New Story Created by" title is config** (`txtStoryFeedCreatedTitle`). It was
  hard-coded English. The starter story's announcement names the stranger instead of the admin.
- `CreateStory()` takes a `{ starter }` option and returns `storyId`. The story thread's opening
  lines are posted in order after commit by `postStoryThreadOpening()`.
- `helper/adminmsg.js` carries the new-bot reinstall DM (cutoff Sat 2026-11-21 16:00 UTC), reads
  the app root's `config.json` so it runs inside the bot's container, takes `--ids` and `--config`,
  and sends one DM per owner.

### Changed after testing
Follow-ups from LeeAnn's live test on 2026-11-19, folded into 3.11.0 with no bump because 3.11.0
had not been announced yet:

- **The starter story's exit line is an embed with a coloured border** (LeeAnn, 2026-11-19,
  after testing 3.11.0), so it stands apart from the turn lines. New key
  `cfgStarterStoryLeavesColor` (`#9B59B6`). The help line under it moved to its own key,
  `txtStarterStoryHelpLine`, and stays plain text, because the Hub invite card LeeAnn likes only
  renders for links in message content, not inside an embed.
- **The starter story uses all of the server's Ground Rules** (LeeAnn, 2026-11-19, after testing:
  the rules show prominently in the thread, so they should match the server's).
  `cfgStarterStoryGroundRules` is now `all`; a comma-separated slug list still works.

## 3.10.2 — 2026-11-14

Provenance: written alongside the work.

### Added
- **Delayed stories show when they start, beside "Delayed" in the status post (2026-11-14).**
  LeeAnn asked for a countdown. The Status box now reads e.g. `⏳ Delayed, starts in 21 hours`
  (a Discord relative timestamp, which ticks down on the reader's side with no edits),
  `⏳ Delayed, starts at 5 writers (2 so far)`, or both joined with "or" when both delays are set,
  since whichever is met first starts the story. The writer count stays current because a join
  already redraws the status post. New pure helper `formatDelayStatus()` in `story/_delay.js`,
  new config keys `txtStatusDelayedStarts`, `txtStatusDelayWriters`, and the generic `txtOr`
  (with the other shared words in config_system.sql).

### Fixed
- **Delayed stories' status posts were never redrawn on startup (2026-11-14).** The startup
  refresh (`refreshAllStatusMessages` in `index.js`) only picked Active and Paused stories, so
  after the 3.10.2 Redeploy a delayed story showed no countdown until a join redrew it. Delayed
  added to that query. No separate bump: found the day 3.10.2 went live.

## 3.10.1 — 2026-11-14

Provenance: written alongside the work. Absorbs everything that sat under Unreleased after
3.10.0, including the back-end and docs work marked "No bump" at the time.

### Fixed
- **`/story add`, `/story manage`, `/mystory manage` and the Manage User panel stopped redrawing 15 minutes after the
  command ran (2026-11-14).** LeeAnn set delay hours in `/story add` more than 15 minutes in:
  the Settings save failed with `Invalid Webhook Token` (50027) at `story/add.js:271`, the panel
  kept showing 0 hours, and no error appeared in Discord. The value had in fact been staged, and
  the story was created with it. Cause: these panels redrew through `state.originalInteraction`,
  the slash command's own interaction, whose token Discord kills 15 minutes after the command.
  Same bug as the edit panel (fixed earlier) and `/storyadmin setup` (fixed earlier).
  - `story/add.js`: modal submits redraw with `interaction.update()`; Create Story shows its
    result through the button click's own token. Previously, past 15 minutes the story was
    created but the confirmation could not be shown.
  - `story/manage.js`, `commands/_myStoryManage.js`: modal submits use `interaction.update()`,
    and every handler that acknowledges a click on the panel now points
    `state.originalInteraction` at that click, so later redraws (Save, Close, Reopen,
    Pause/Resume, rating confirm) use a token no older than the last panel interaction. The
    rating-change prompt now refreshes the panel first and posts the prompt as a follow-up, so
    Confirm can redraw it; that redraw is best effort past 15 minutes (the rating is staged
    either way, and the next panel click shows it).
  - `story/_manageUser.js`: the Manage User panel's Pen Name modal (from `/storyadmin user` or
    Manage Users on `/story manage`) redraws with `interaction.update()`.
  - `story/_manageTurnActions.js`: after Extend, the main-panel refresh is best effort (it is a
    different message from Manage Turns, so it has no fresh token of its own). The extension
    itself is saved and confirmed either way.
  - **No more silent failures on these panels.** Their error handlers only showed
    `txtActionFailed`/`errProcessingRequest` if the interaction had not been acknowledged yet, so
    a failure after the acknowledgment (as above) showed nothing in Discord. New
    `replyActionFailed()` in `utilities.js` replies before acknowledgment and sends an ephemeral
    follow-up after it. Used by the catch blocks in `add.js`, `manage.js`, `_myStoryManage.js`
    and `_manageUser.js`. Tests in `test/utilities.test.js`.
- **Rating hint on the Story Info tab now respects the Ratings Filter (2026-11-14).** The line
  under Rating on `/story add` and `/story manage` always read `txtRatingDesc` ("Filter M & E to
  NSFW channel (if set up)"), even on servers with the Ratings Filter on, where M and E aren't
  offered. `buildStoryPanel()` in `story/_metadataModals.js` now shows the new
  `txtRatingDescFiltered` ("This server keeps stories at Teen or lower") when
  `state.ratingsFilter` is set. Reported by LeeAnn.

### Changed
- **Hub announcement embed title shortened (2026-11-14).** `txtHubAnnouncementTitle` changed
  from "📢 Round Robin StoryBot Announcement" to "Hub Announcement". The announcement text
  itself already opens with the emoji and the app name, so the old title doubled both, and
  "Hub Announcement" matches the setting named in the opt-out line. Config only, picked up by
  `sync-config.js` on the next deploy. Affects future broadcasts only, not posts already sent.
  `docs/tools/hub-announcement-counter.html` updated to match: the title, footer and opt-out
  notice now use 196 characters, not 216, so the two boxes together hold 5,804, not 5,784.
- **SSH password login turned off on the Hetzner VM (2026-11-06).** `HOSTING.md` said SSH was
  key-only, but cloud-init's `50-cloud-init.conf` had password login enabled and the SSH log
  showed bots guessing the root password from public addresses. Added
  `/etc/ssh/sshd_config.d/00-no-password.conf` (`PasswordAuthentication no`) on the server, and
  gave the owner's phone its own key. Server config and docs only, no code change.
  `HOSTING.md` now describes the real setup and the allowed keys (including Coolify's, which
  must stay), and notes that the Hetzner cloud firewall is evidently not applied to the server.
- **bot-hosting.net account deleted, hosting docs brought up to date (2026-11-06).** The whole
  bot-hosting.net account is gone, including this bot's stopped slot and its old database, so
  there is no rollback target any more. Docs only, no code change: `docs/reference/HOSTING.md`
  now says that, records that the `ufw` rule for `65.21.16.214` and the
  `storybot`@`65.21.16.214` login were removed, replaces "Backups: none yet" with the enabled
  Hetzner server backups, and adds sections on the other app now on this VM (Agshar, sharing
  the MariaDB with its own database and accounts), connecting with MySQL Workbench over an SSH
  tunnel, and the two firewalls.
- **Hosting moved to Hetzner + Coolify (2026-10-12).** The bot process moved off bot-hosting.net
  onto the Hetzner VM that already ran the database, and now runs as a Coolify
  application with full root access. `config.json` is a Coolify File Mount, and
  `db.host` is now `10.0.1.1`. Docs only, no code change: `docs/reference/HOSTING.md` rewritten
  (bot-hosting.net details moved to a Legacy section), plus the Host/Startup bullets in
  `CLAUDE.md`, the PR template's post-merge checklist, and `docs/INDEX.md`. The
  bot-hosting.net slot is stopped, not deleted.
- **"Export Entries for Editing" is now "Export All for Editing".** LeeAnn, 2026-11-04. The
  button exports every turn in the story, so "All" says what it does. `btnExportForEditing`'s
  value changed, and the help page's bolded mention of it in `txtHelp6Export` follows. Wording
  only, no bump.

### Added
- **Hub broadcasts can span several embeds.** `broadcast.js` used to send `ANNOUNCEMENT` as one
  embed and refuse anything over 4,096 characters, which ruled out the v3.2.1 → v3.10.0 post.
  A line holding only `=====` now cuts it into one embed per part in the same message
  (`splitAnnouncement()`, `test/broadcast.test.js`), with the title on the first embed, the
  footer on the last, and the opt-out notice after them. The guard checks each part against
  4,096 and the whole message against 6,000, and logs each part's length. Back-end only, no
  bump.
- **`docs/tools/hub-announcement-counter.html`**, the character counter used to draft that post,
  saved so it is there next time. Its two boxes match the split above.
- **`ANNOUNCEMENT` holds the v3.2.1 → v3.10.0 changelog and the new-bot install notice**,
  LeeAnn's text. Sent 2026-11-13 (armed in `aa69531`, disarmed in `dd82a17`) and archived as
  `public/2026-11-13-v3.2.1-v3.10.0.md`.
- **Plan: staging bot and Claude Code on the VM** (`docs/plans/PLAN-staging-and-agent-on-vm.md`).
  Setup steps for a walled-off agent user, staging DB and staging bot, plus the seed/reset
  script as the next build. Docs only.
- **`docs/reference/DB-ACCESS.md`: querying the production database from a laptop.** MySQL
  Workbench over an SSH tunnel to the VM, a read-only `workbench_ro` login so exploring can't
  change anything, the `mariadb-dump` command for a backup by hand, and fixes for the three
  likely connection failures. Port 3306 stays closed. Docs only.

### Fixed
- **Removing the bot no longer closes a server's stories while the bot moves to a new
  application.** `closeOrphanedGuildStories` ends every active turn, closes every open story
  and cancels the jobs of a guild that looks uninstalled: on `GuildDelete`
  (`index.js`), on an Unknown Guild error refreshing status posts at boot (`index.js`), and on
  one from a job (`job-runner.js`). During the move (switch 2026-11-20) both look like an
  uninstall when they aren't one: an admin removing the old bot while it still runs, and a
  server the new bot hasn't been invited to yet. New `ORPHAN_CLEANUP_PAUSED` in `utilities.js`
  (true for now) makes it log and return false instead, and a job that hits this stays pending
  and retries every 6 hours rather than being cancelled. To be set back to false once the move
  settles (`docs/TODO.md`). No bump.
- **The privacy policy sync could stop the bot from starting under a new bot application.**
  Every boot edits the pinned policy post in the Hub's #rules, and Discord only lets a bot edit
  its own messages. With the move to a new application ID (Nov 2026), the post belongs to the
  old bot, so the edit would be refused, the error was uncaught, and a failed deploy exits the
  bot on every boot. A refused edit now posts and pins a fresh copy (the old one is left for an
  admin to delete), and a failed post is logged rather than thrown. `privacy-policy.js`. No
  bump.
- **3.10.0 never started: migration 026 failed on the production database.** Every boot of the
  3.10.0 build stopped at `Cannot drop index 'unique_turn_order': needed in a
  foreign key constraint`, and `index.js` exits on a failed migration, so the bot was down
  until this shipped. Production's `story_entry` predates April, when its `turn_id` foreign key
  was declared in the same `CREATE TABLE` as `UNIQUE KEY unique_turn_order (turn_id,
  order_in_turn)`, so InnoDB used that unique index to back the key and never built one of its
  own, and MariaDB will not drop the only index a foreign key can use. 026 now adds
  `INDEX turn_id (turn_id)` before the drop. On a database built from today's `init.sql`
  InnoDB already gives the key an index by that name, so the new statement does nothing there.
  The failed boots had already committed 026's first two statements (the `entry_order` column
  and its backfill); both are guarded, so the rerun picks up where it stopped. Reproduced
  against a local MariaDB built in the pre-April shape: the unpatched file fails with the
  production error, the patched file completes 026 and 027 on that same half-migrated
  database, the backfill numbers each story by `started_at` with a deleted entry keeping its
  slot and a pending draft left NULL, and a second boot reports nothing pending. A database
  built from `init.sql` ends up with exactly one index on `turn_id`.
- **The edit panel stopped responding 15 minutes after `/story edit`.** LeeAnn hit it on
  2026-11-06: Save Changes on an import failed with `Invalid Webhook Token` (50027), and only
  the confirm message's text changed. Every redraw went through `state.originalInteraction`,
  the interaction that opened the panel, and Discord lets a bot edit its reply to an
  interaction for only 15 minutes. Panel buttons now redraw through the click's own
  interaction, which always carries a fresh token, so the panel keeps working for as long as
  the edit session lasts (until Back to List, a new `/story edit`, or a bot restart). Actions
  confirmed from a message of their own (the import confirm, the writer picker, a History
  restore) turn that message into the updated panel and delete the old one, through the new
  `story/_editPanelReply.js` (`promoteToPanel`). Past 15 minutes the old panel can't be deleted
  and stays on screen until clicked, but its buttons still work. The History browser's own
  buttons now edit the history message through their click as well. `edit.js`,
  `_editFileRoundTrip.js`, `_editHistory.js`. Not live-tested yet. The Add, Manage and
  `/mystory manage` panels still redraw through the opening interaction and have the same
  15-minute limit, not changed here.

---

## 3.10.0 — 2026-11-01

Provenance: written alongside the work.

MINOR. The editing revamp: an entry can be exported as plain text, edited anywhere, and imported
back, one turn at a time or the whole story at once, and a story's reading order is now its own
fact rather than a side effect of when each turn happened. Shipped as one bump rather than moving
the number on each step toward it -- LeeAnn approved the hold and the 3.10.0 target on 2026-10-20,
and the number again on 2026-10-22. Chapters and series are 4.0, where the unit of the product
changes. Design: docs/plans/completed/PLAN-copyedit-round-trip.md.

Everything below shipped together, including the items marked "no bump" when they landed on main
ahead of this release.

### Added
- **The whole-story import: an edited export comes back and rewrites the story's structure.**
  The file the story export already produces, edited anywhere and uploaded from the Manage
  Entries picker. Its block order becomes the story's reading order, a changed writer name in a
  turn line re-credits that turn, and a block the editor deleted removes it -- a soft delete, so
  it keeps its slot between the turns it sat between and Restore brings it back there. A block
  for an entry that is currently deleted brings it back, which is the same rule read the other
  way. Everything decidable from the file alone is decided in `story/_importPlan.js`, which has
  no database and no Discord in it, because this is the part that has to be right.
  Nothing is written until a per-turn confirmation -- one line per changed turn
  (`20. Maria - 1,420 to 1,380 words (moved to turn 2)`, numbered as the editor's own file numbers
  that turn, with a removal on a line that carries no second word count), removals listed individually rather
  than counted, since a word processor that eats the tail of a file then arrives as a list of
  turns the editor recognises. A move is measured against the other turns rather than against the
  turn's own old number: dragging one block to the front renumbers everything behind it, so the
  naive comparison reports a move per turn in the story and a change count to match, where what
  the editor did was one move. `movedEntryIds` reports the fewest turns whose removal leaves the
  rest in their original sequence. A turn edited in Discord after the file was exported is marked on
  its line, the one thing in the summary the editor cannot have known about; the embed turns red
  when anything is being removed or overwritten unknowingly. Six things refuse the file outright
  rather than offering a summary to approve: an id that is not a turn of this story, the same id
  twice, a writer name nobody in the story has (matched against every writer ever joined to the
  story, uncapped -- the same list feeds the Change Writer picker, where it is capped at Discord's
  25 options, and a story with more writers than that would otherwise refuse its own unedited
  export), a block emptied of its prose (deleting the whole
  block is how a turn is removed, and saying so is the difference between an accident the editor
  can fix and one they cannot see), a block too long for the `TEXT` column, and a file with no
  turn lines at all. A refusal reports **every** problem in the file rather than the first, as one
  bulleted report -- a header line, then a bullet per kind naming every turn or writer that hit it
  (`- Turn ID Mismatch: 22, 49, 27 not found in story`) -- because the editor fixes them in the
  word processor and uploads again, and one upload per typo on a 50,000-word file is a chore. The
  bullet wording carries no *is* or *are*, so one item and twenty read the same with no plural
  forms to maintain. A report too long for a message goes over as a `.txt` attachment. Applying is one transaction: the history row before the content it replaces,
  the status flips, the writer repointed with its own log row, then the whole reading order
  rewritten from the plan's sequence. The upload modal carries no instructions line, and no file
  label or nothing-changed string of its own: it reuses `lblEditImportFile` and
  `txtEditImportNoChange` from the single-entry round trip, where LeeAnn had already approved that
  text -- "use the text from the single import" (2026-10-22). Twenty config strings, where the
  draft had twenty-three.
- **The single-turn file round trip on the edit panel.** Download one turn as plain text, edit it
  anywhere with no page boundaries, upload it back. This is the actual fix for the page problem:
  the edit modal splits an entry into 3800-character pages because Discord's text input cannot
  hold more, so a change across a page seam has to be made twice and a find-and-replace over a
  whole entry cannot be made at all. Two buttons rather than one framing it as a single "edit as
  file" action -- LeeAnn, 2026-10-21: the gap between downloading and uploading is "several
  minutes, if not hours or days", and an interaction token on the download message is dead in
  about fifteen minutes, so the import has to start from the panel. **Export for Editing** and
  **Import Edited Entry**, not Download and Upload -- that is the word pair the rest of the bot
  already uses, and the buttons name the entry rather than the turn because they act on its
  content. The file is the whole-story export's format narrowed to one entry: the
  `[[turn N | #id | writer]]` delimiter first, the prose verbatim, then the `[[exported-at]]`
  trailer. It keeps the delimiter even with one entry in it, because the id is what makes "this
  is the wrong file" and "this entry changed in Discord since you exported it" answerable. Import
  goes through a modal file field (`FileUploadBuilder` wrapped in a `LabelBuilder`, verified
  against the installed builders) carrying one line of text on the field itself. Nothing is
  written until a confirm that states the word count either side and says the current text goes
  to the entry's history first; the conflict warning rides on that same confirm rather than
  opening a second one, and names the Save button under it by substituting that button's own
  label, so the two cannot disagree. One message covers both ways a file
  can fail to be this entry's -- it is another entry's, or it has no turn line at all -- because
  either way the first line is wrong and the fix is the same. A file matching the entry as it
  stands changes nothing and says so, and content over 65,000 bytes is refused rather than
  silently truncated by the `TEXT` column. No Cancel button anywhere in the flow: it is all
  ephemeral, so dismissing the message is the way out. An import is a new submission of the whole entry, so
  it goes through the same mention resolution a modal save does. `story/_editFileRoundTrip.js`
  holds all of it; the two buttons share the panel's last row with Back to List, which keeps the
  worst-case panel at four of Discord's five action rows.
- **Change Order and Change Writer on the Manage Entries edit panel** (migration 027). Two
  buttons on the manage row, so a story can be reordered and an entry re-credited without
  touching the database by hand. Change Order asks for a turn number -- the number an editor
  already sees everywhere else, never a raw `entry_order` -- and permutes `entry_order` so the
  sequence stays dense: one shift across the displaced range, then the entry's own new value,
  in one transaction. The shift deliberately covers every status, deleted rows included, because
  a soft-deleted entry keeps its slot so Restore stays a plain status flip; a renumber that
  carried only confirmed rows would leave a held slot behind to collide with a live one. Change
  Writer repoints `turn.story_writer_id`, which every display resolves through a join, so there
  is no denormalised copy to chase. Its picker offers every writer ever joined to the story
  rather than only active ones -- crediting an entry is not a question of who may write next --
  and on the story's most recent turn it says that changing the writer also changes who is up,
  since `PickNextWriter` reads the latest turn's writer. Both buttons are disabled on a deleted
  entry. Neither is called "Reassign": `btnTurnReassign` already means "Reassign to Previous" in
  Manage Turns.
- **`story_entry_edit` became a per-entry event log** (migration 027). It held content versions
  only. A reorder and a writer change are changes to the same entry and belong in the same
  history, so the table gained `change_type` (NULL means content version, which is what every
  existing row is), both writers' ids and names, and both positions. `content` became nullable.
  Both sides live on the row rather than only the previous value because the history panel pages
  one row at a time and has nothing else to render from, and the names are snapshots for the same
  reason `edited_by_name` is one: a writer who later leaves, or renames their pen name, must not
  rewrite what the history says happened. Typed columns rather than a detail JSON like
  `guild_event` has, because the panel reads these rows on every page turn and mysql2 3.23
  changing how it returns MariaDB JSON columns already took out every background job once.
- **`story/_entryChangeLog.js`** — the writers of those non-content rows (`logEntryReorder`,
  `logEntryWriterChange`), plus `listStoryWritersForCredit` for the picker and `readEntryWriter`
  for the log's previous side.
- **A test that reads every migration file the way the runner does.** `runMigrationFile` splits
  on the statement separator and strips comment text afterwards, so a separator written inside a
  comment cuts that comment in half and glues its tail to the front of the next statement. The
  note at the top of migration 026 did exactly that by naming the character it was warning
  about, which would have failed at deploy with no way to run the migration by hand; it was
  fixed before the migration shipped, and `test/migrationFiles.test.js` now asserts that every
  statement in every migration begins with a SQL keyword. Migration 001 carries the same defect
  in a parenthetical and is listed as a known exception: it is stamped as applied on every
  existing database, so nothing has hit it, but a fresh install would.
- **`story_entry.entry_order` — a story's reading order as a column of its own** (migration 026).
  Display order was derived entirely from `turn.started_at`, which is also the record of when a
  turn happened. Those are two different facts, and reordering a story for publication must not
  rewrite its history, so order moved to its own column and `started_at` was left alone. The
  column is on `story_entry` rather than `turn` because a skipped or timed-out turn produces no
  entry, and because migration 021 limits a turn to one confirmed entry — so ordering confirmed
  entries is the same thing as ordering turns, with no contiguity to maintain. Backfilled from
  the existing `started_at` ordering, covering confirmed and deleted rows: a soft-deleted entry
  keeps its slot so Restore returns it where it was, which also means every later renumber has
  to carry deleted rows. Abandoned quick-mode drafts stay NULL. A new entry takes `MAX + 1` over
  every status, inside the transaction that confirms it, so it can never land on a held slot.
- **`story/_entryOrder.js`** — one definition of reading order. `turnNumberSubquery()`,
  `confirmedEntryCountSubquery()` and `entryOrderSort()` replace fifteen hand-copied numbering
  subqueries across twelve files and five separate `ORDER BY t.started_at` display sorts. That
  duplication is exactly how numbering and display order drift apart, and the same pattern that
  had already produced a stale config-key list and a duplicate modal in `story/read.js`.

- **"Add Page" on the edit panel.** An entry's pages are a modal-size artifact, not stored
  structure: `story_entry.content` is one column and `chunkEntryContent()` splits it at render
  time to fit Discord's 4000-character text input. Growing an entry past its current page count
  therefore meant saving and reopening to force a re-chunk, and the only hint to that effect
  (`txtEditModalPageHint`'s predecessor) was a `TextInputBuilder` placeholder, which never renders
  because the modal always pre-fills the field with `setValue()`. The workaround in practice was
  padding an entry with junk text to force an extra page. `btnEditAddPage` appends an empty page
  and opens it. It appends at the content length read inside the submit handler rather than the
  offset captured when the button was pressed, so an edit landing in between cannot make it splice
  at a stale position, and it supplies the paragraph break the page has no seam of its own to carry.
  An added page submitted empty is discarded rather than rejected — on a new page, empty means
  "never mind". Emptying a page that holds real text is still refused.
- **`EDIT_PAGE_LIMIT`** (`utilities.js`) — the 3800-character page budget, now exported and used as
  `chunkEntryContent`'s default. The two UI strings that quote the number read it from here, so the
  text cannot claim a limit the splitter does not use.
- **`EDIT_PANEL_CONFIG_KEYS`** (`story/edit.js`) — one exported list of every config key the edit
  panel and modal read. `story/read.js` kept a hand-maintained copy, which went stale the moment a
  key was added in `edit.js`: the modal would then render key names instead of text.
- **"Export Entries for Editing" — a plain-text export of a story's entries.** Offered beside the
  two HTML exports on `/story read` and on the close announcement. The HTML export is rendered
  (markdown converted, `[[break]]` replaced by the story's divider, `[[a|b]]` turned into a tooltip
  span, images embedded as data URIs), which is right for publishing to AO3 and wrong for editing,
  because what you edit is not what is stored. This one writes `story_entry.content` verbatim, so a
  copyedit can be compared against what went out without reversing a render.
  The file opens with the title, counts, status, export date and the writer list, then a legend
  describing the markers and the markdown it supports — the format spec the file carries for
  whoever (or whatever) edits it.
  Each entry is preceded by `[[turn N | #entryId | writer]]`. The entry id is what a future import
  will match on, because it is the only part of that line that never changes: the turn number is a
  display number computed from the entry order, so one entry is turn 4 before a reorder and turn 7
  after it, and once import can reorder, the file's turn numbers are input for the new order rather
  than identity. A writer name is not unique either. Turn and id sit in fixed leading positions
  with the name last, so a pen name containing a `|` cannot shift what the parser reads as the id. The delimiter is fixed in
  code rather than config, matching `[[break]]` in `story/_entryMarkup.js` — it is a structural
  token, and a guild rewording it would break import rather than translate it. `show_authors` is
  honoured for both the writer list and the per-entry
  labels, because this file is reachable from the public close post.
  The header's writer list is everyone who has an entry in the work, in order of their first one,
  derived from the entries rather than from `fetchStoryForExport`'s writer list. That list is
  active members only, which is the wrong set for a header that credits the prose in the file: a
  writer who has since left still wrote some of it, and a member who joined but never wrote did
  not. The HTML export's own writer line and the `writerCount` both exports return are unchanged.
- **Image links may now be any https image URL, not only Discord CDN attachments.** A writer
  can point at an image they host themselves, and change one by editing the `[caption](url)`
  text — which is what makes images survive the copyedit round trip, since there is no token
  or images table to keep in step.
  New **`story/_imageUrls.js`** is the single definition of "this URL is an image", replacing
  seven separate hard-coded `cdn.discordapp.com/attachments/` patterns across four files
  (`_exportImages.js`, `export.js`, `_entryRenderer.js`, `_storyStatus.js`) that had already
  drifted in their delimiter sets.
  It keeps two jobs deliberately apart: what counts as an image (any https image URL) and what
  needs a fresh Discord signature (Discord CDN only). `collectImageUrls` now returns
  `externalUrls` alongside `attachmentUrls`, and only the latter reaches Discord's refresh
  endpoint — an external link has no signature to refresh.
  Validation is on shape, never by fetching: https only, a known image extension, and no bare
  IP literal or loopback host, since the bot fetches these URLs itself and a link is a request
  it makes on someone else's behalf. A hostname that resolves to a private address still gets
  through — stopping that needs resolve-then-connect control Node's fetch does not offer — so
  the existing `image/*` content-type check, timeout and size caps in `fetchImage` remain the
  rest of that defence. Nothing is checked for existence: a link that rots later renders as the
  same visible placeholder it always did, and a writer never waits on an HTTP round trip to
  save an entry.
- **`buildExportStamp`/`parseExportStamp`** (`story/_exportText.js`) — the editing export now
  ends with a machine-readable `[[exported-at <ISO instant>]]` trailer. The header's human date
  is untouched and stays day-precision; the trailer carries the precision import needs to ask
  whether an entry was edited in Discord after the file was exported. An older file without one
  still imports, it just cannot be conflict-checked.
- **`story/_exportData.js`** — `fetchStoryForExport`, the one query path both exports use, lifted
  out of `export.js` so the two export modules share it without importing each other.
- **`buildCloseExportRow` and `EXPORT_ROW_CONFIG_KEYS`** (`story/_exportText.js`) — the close
  announcement's export row, which `story/close.js` and `story/_manageClose.js` each held a
  byte-identical copy of, so adding a third button meant editing it twice.

- **`Dockerfile` and `.dockerignore` for the Coolify host.** The bot moved from bot-hosting.net
  to Coolify on the Hetzner server on 2026-10-12. Coolify's default Nixpacks build reinstalled
  every npm package on each deploy (about 100 seconds), because copying the changed code
  invalidated its install cache. The Dockerfile installs packages in their own layer before
  copying the code, so a code-only deploy reuses the cached install. It takes effect once the
  Coolify app's Build Pack is set to Dockerfile. `config.json` stays out of the image and is
  still supplied by Coolify as a File Mount at `/app/config.json`. No bump: deployment tooling
  only, no change to the bot's code or behavior.
- **A style standard for the help pages**, `docs/reference/help_style_guide.md`, approved by
  LeeAnn 2026-10-22. Six rules, the load-bearing one being that an emoji is a topic's name rather
  than decoration: the same topic wears the same emoji everywhere in the help and two topics never
  share one. Emoji organize the help, they do not mirror the app -- a heading may carry one the
  button it describes does not. It also records the drift measured against those rules the day it
  was written, none of it fixed yet because every item is user-facing text: the three admin pages
  use three different emoji for one set, Turn Thread Privacy is two different emoji on two pages,
  and one emoji covers five unrelated topics. The `Create style_roadmap.md` backlog item, which
  predates this and already carried the app's button and emoji policy, now links it and records
  what an audit of the 118 button labels actually found.
- **A help section for the story exports**, `lblHelp6Export` / `txtHelp6Export`, her copy. The
  three export buttons on `/story read` had no help anywhere -- the only export the help
  documented was the single-entry one. It renders between Reading a Story and Editing an Entry,
  because the plain-text export is the route into editing a long entry and this is the section
  that points there.

### Changed
- **The help copy for reading and editing is hers now**, applied from the doc she edited in place:
  `txtHelp6Read` (images show on the page where they appear, rather than as placeholders with alt
  text, which is what the entry renderer actually does since 3.9.0), `txtHelp6Edit` (rewritten
  around the two in-Discord routes, then the file round trip, and it now says admins can delete
  and restore rather than only edit), and `txtHelp6EditPages` (the Add Page sentence points at
  the last page, matching where the button now renders). `txtHelp5AdminControls` gained a **Manage
  Entries** block between Manage Turns and Manage Users, covering Edit Entry, Change Order, Change
  Writer and Import Edited Story. Three mechanical normalizations to her draft, all flagged to
  her: the bullet emoji came off that block so it matches the two blocks around it, sentence
  capitalization and terminal periods were made consistent with the rest of the page, and
  "comfirm" became "confirm".
- **The export and import buttons are plain text.** All six: Export (no breaks), Export (breaks
  with turns and names), Export Entries for Editing, Export for Editing, Import Edited Entry and
  Import Edited Story. The three story-level exports had drifted to `⬇`, `⬇` and `📝` across three
  releases, so they were first given one `📤` each to match -- which was worse, and she said so:
  "I wanted to use only one emoji in the places that need them, not put it everywhere the word
  export appears," and then "Id almost rather err on keeping them all out until we have a mindful
  style plan." So they are out, and `docs/TODO.md` has said "button labels are plain text only"
  since long before this. The other 44 styled buttons are untouched pending that plan. The help
  section keeps its `📤` heading, because a help heading is where an emoji does work.
- **Help body text names a button by its words, never by its emoji.** The copy had quoted the
  labels verbatim, so one sentence carried three identical `📤` the moment the export buttons were
  made to match -- LeeAnn: "asking you to make all the export buttons match looks ridiculous."
  Six quoted labels lost their emoji (`Export (no breaks)`, `Export (breaks with turns and
  names)`, `Export Entries for Editing`, `Export for Editing`, `Import Edited Entry`, `Add Page`)
  and the rule in `help_style_guide.md` now says so explicitly, with her reasoning: the words
  already say which button is which, and three identical icons in a sentence say nothing. The
  `txtHelp4Metadata` field list keeps its emoji, which is the one documented exception.
- **Every help page title and section heading now follows the emoji standard**, 17 rows in
  `config_help.sql`, approved line by line by LeeAnn 2026-10-22. The three Admin pages were 🔧,
  🎛️ and 🛠️ -- three emoji for one set, which is why the pages did not read as a series -- and
  are now all 🛡️, administration, with the em-dash doing the distinguishing. 🔑 became
  permissions (Who can use `/story manage`, Story Admin Role) and handed Turn Thread Privacy to
  🔒, privacy everywhere. 📖 went back to meaning reading alone: the contents menu is 🪺, a
  robin's nest for a round robin bot, the Overview page is 🧭, Reading & Editing took 📚 and Find
  & Join took 🔍. Normal Mode is 🧵, a thread per turn, which frees 📜 for Ground Rules. 👑 is the
  story creator and fills Story Creator's Join Options, the one heading that had no emoji at all.
  Your Dashboard is 🎛️ in both the places it appears rather than 📅 in one and 🗂️ in the other.
  Story Mode and Ratings Filter deliberately keep the same 🚦 -- her call, and recorded in the
  guide as an exception rather than left to look like drift: a stoplight is right for either,
  since one paces a story and the other gates what may be in it. The full vocabulary is in
  `docs/reference/help_style_guide.md`, and the file's own header comment now points at it.
- **Add Page appears only on an entry's last page.** It appends an empty page to the end of the
  entry, so from page 3 of 5 it looked like it would insert a page there -- LeeAnn, 2026-10-22:
  "its just not intuitive. Add Page should only appear on the last page of an entry edit." The
  button is now pushed onto the panel only when the page on screen is the last one.
  `txtEditModalPageHint`'s closing sentence became a `{?...?}` optional block whose `[add_label]`
  token is supplied only on that page, so no page points at a button it is not showing; the
  wording is hers, unchanged, and the label is substituted from `btnEditAddPage` rather than
  spelled out.
- **The edit panel is the same panel from every route it is opened by.** The file round trip's two
  buttons were gated off the panel that `/story read`'s Edit button opens, because `read.js` fetches
  `EDIT_PANEL_CONFIG_KEYS` and the new labels were not in it -- so the same interface rendered two
  ways depending on how the writer got there, and the help page documents both routes as
  equivalent. LeeAnn, 2026-10-22: "the Edit interface should not be rendered differently if
  accessed from different places." `EDIT_FILE_CONFIG_KEYS` is now spread into
  `EDIT_PANEL_CONFIG_KEYS`, and `buildEditMessage` no longer takes an option for the buttons at
  all, so a caller cannot render a panel without them. That spread made the `edit.js` /
  `_editFileRoundTrip.js` import cycle load-order dependent (`Cannot access
  'EDIT_FILE_CONFIG_KEYS' before initialization` from whichever file was loaded first), so
  `handleImportConfirm` now takes `buildEditMessageForState` as an argument instead of importing
  it, which also puts the dependency the right way round -- the panel knows about the file round
  trip, not the other way about.
- **`parseEntryDelimiter` now returns the writer name** from a turn line, as `writerName` (null
  when the file carries none, which is what a story with `show_authors` off exports). The
  whole-story import reads it as the reassignment instruction, so "no name" had to be
  distinguishable from a name. The name stays the last field of the line, which is why a pen name
  containing a `|` still cannot shift what the parser reads as the id.
- **The edit-history panel now renders a change row as a change, not as an empty version.** A
  reorder or a writer change has no content to show, page through or restore, so those rows get
  their own title and byline and a one line description of what changed, and their Restore button
  is disabled rather than hidden -- LeeAnn, 2026-10-22: a move or a writer change is set again
  with the button that set it, and undo exists only for bringing back a deleted entry. The
  restore execution refuses a non-content row as well, so a stale button cannot write a NULL over
  an entry. Four strings that were inline template literals in `story/_editHistory.js` moved into
  config at their shipped wording (`txtEditHistoryVersionTitle`, `txtEditHistoryEditedBy`, and the
  two restore warnings, which already existed as `txtEditRestoreWarning{Multi,Single}` and were
  being hardcoded alongside them).
- **Export filenames now carry the story number you can see, and the time.** Both exports built
  their name from the internal `story_id`, so the number in the filename matched nothing visible
  in the UI, and neither carried a timestamp — exporting the same story twice left `(1)` and `(2)`
  in a downloads folder with nothing to tell them apart, which matters now that files round-trip
  for editing. They now share one builder (`buildExportFilename` in `story/_exportData.js`) and
  come out as `storybot3_a_test_story_entries_2026-10-21_2348.txt`: `guild_story_id`, the
  sanitized title, an optional part, then the export instant in UTC on a 24-hour clock. No colon,
  because Windows forbids one in a filename and macOS has historically read it as a path
  separator; no trailing `Z`, because it reads as jargon to almost everyone who sees the file.
- **The filename sanitizer stopped mangling titles.** It replaced every non-alphanumeric
  character, turning "The Dragon's Keep (Part 2)" into `the_dragon_s_keep__part_2_`. It now
  removes only what a filesystem refuses (`\ / : * ? " < > |` and control characters), collapses
  whitespace runs to one underscore, and truncates at 60 characters with any dangling separator
  trimmed.
- **The plain-text export's download message was rewritten** in the editor's own words, replacing
  wording ("the formatting markers will still mean what they mean") that said nothing. It now
  says what to do: keep the markdown intact, and do not remove each turn's first line, because
  that is the id the import matches on.
- **The export file's legend now explains how to rearrange a story, because now you can.** It
  told the editor not to renumber, merge or reorder entries, which was true until the whole-story
  import landed and turned the same paragraph into an instruction not to use it. It now names the
  `#id` after the `#` as the one thing that must survive unchanged, says the turn number and the
  writer name are there to be read and are recomputed on import, and gives the three structural
  edits as block operations: move a whole block to reorder, change the name on a turn line to
  re-credit, delete a whole block to remove a turn (restorable from Manage Entries). It closes by
  saying a summary of changes comes back for confirmation before anything is applied. LeeAnn's
  wording over three passes on 2026-10-22, recorded in full in the plan doc.

### Removed
- **`story_entry.order_in_turn` and its `unique_turn_order` index**, dropped by migration 026.
  The column was removed from `init.sql` in April 2026 along with every query that read it, but
  no migration ever dropped it, so any database created before then was still carrying it
  unused. Both drops are conditional, since a database created after April never had either.
  The index is dropped explicitly rather than left to the column drop: in MariaDB, dropping a
  column that belongs to a multi-column index removes the column *from* the index instead of
  dropping the index, which would have left a `UNIQUE KEY` on `turn_id` alone — a constraint
  nobody intended, and one that would stop a turn ever holding a second row. Reviving the column
  instead was considered and rejected: its name scopes order to a turn when what is needed is
  story-wide, and its unique key constrains the wrong pair.
- **`txtExportTextFooter`, the plain-text export's last human line.** It reprinted the entry count
  under the body. Its only real purpose was showing the file wasn't truncated, and the
  `[[exported-at]]` stamp that follows it does that for the importer — so all it told a reader was
  that they had reached the end of the file they were already looking at.

- **The edit modal's per-page guidance is a `LabelBuilder` description, not a placeholder.** It sits
  under the field label and is always visible, with 1024 characters of room against a placeholder's
  100. This moves the one modal in this file from the deprecated `addComponents` path to
  `addLabelComponents`.
- **`story/read.js`'s Edit button shares `edit.js`'s modal builder.** It had assembled a third copy
  of the same modal with its own hard-coded title, label and placeholder, and its placeholder
  described the save-and-reopen workaround that Add Page replaces.
- **Four user-facing strings moved out of code into config:** `lblEditEmbedTitle`,
  `txtEditEmbedFooter`, `lblEditModalTitle` and `txtEditModalPageHint`. Wording is unchanged from
  what shipped. The page suffix is a `{?...?}` optional block, stripped when an entry is one page,
  rather than a suffix assembled inline.
- **`story/read.js`'s Edit button label** was the hard-coded string `'Edit'`; it now reads the
  existing `btnEditOpen`, which holds the same word.
- **`?? 'fallback'` defaults dropped** from `lblEditEntryContent`, `lblPageJumpOption`,
  `lblPageJumpPlaceholder`, `lblPageJumpOptionTurn` and read's own `lblPageJumpPlaceholder`. Config rules forbid them, and they were masking a missing key —
  `getConfigValue` already logs a `show: true` error and returns the key name on a miss, which also
  reaches the hub log channel.

### Fixed
- **Edit Next Entry advances more than once.** The button was built in `handleEditModalSubmit`,
  the save-an-edit path, so it appeared only on the panel rendered after a save. Clicking it
  opened the next entry through `openEditSession`, whose panel did not carry it, so a second
  advance was impossible until something was saved -- reported by LeeAnn 2026-10-08, sitting in
  no branch and, until now, in no backlog file either. The next entry is resolved in
  `openEditSession` onto the session (`findNextEntryId` in `story/_entryOrder.js`, extracted from
  the query that was inline in the save path) and the button is rendered by `buildEditMessage`
  like every other button on the panel, so every route that opens an entry carries it and every
  rebuild keeps it. It is refreshed after a Change Order, since moving the entry changes which
  turn comes next. Still admin-only, as it was. Its label was a hardcoded `'Edit Next Entry →'`
  string literal -- the last user-facing text in the edit panel that could not be changed without
  a deploy -- and is now `btnEditNextEntry`, at the wording that shipped.
- **Migration 001 would have crashed a fresh install.** Its backfill comment read "safe to
  re-run; only updates rows where 0", and `runMigrationFile` splits a migration on the statement
  separator *before* it strips comment text -- so the words "only updates rows where 0)" ended up
  glued to the front of the `UPDATE` that follows, which MariaDB rejects. Every existing database
  has 001 stamped as applied, so nothing ever hit it, but a new install runs the migrations for
  real. Found 2026-10-22 while fixing the same mistake in migration 026 before it shipped, and
  `test/migrationFiles.test.js` now checks every migration the way the runner reads it, with
  nothing exempt.
- **Discord's `___text___` (underline + italic) lost an underscore in the HTML export.** The
  underline pre-pass is lazy, so `__(.*?)__` took the first two underscores and the shortest
  run to the next pair, rendering `___both___` as underlined `_both` with a stray trailing
  underscore. A `___(.+?)___` pass now runs first. Plain `__underline__` was never affected.
  Fixed in this batch rather than deferred because it affects the round trip: markdown edited
  in an export file has to render back correctly.
- **Every background job failed on the new host with `"[object Object]" is not valid JSON`.**
  The `job.payload` column is `JSON`, which MariaDB stores as LONGTEXT, so mysql2 always returned
  it as a string and `processJob` ran `JSON.parse` on it. mysql2 3.23.0 (July 2026) started
  reading MariaDB's extended column metadata and parsing JSON columns itself, so the payload now
  arrives as an object. With no lockfile and `^3.15.3` in `package.json`, the Coolify build's
  fresh install pulled 3.24.x. The parse also ran after the job was claimed and outside the
  try/catch, so each failure skipped the retry logic, surfaced as a "poll error", and left the
  job stuck in progress until the next restart re-queued it (job 1735, departedWriterAudit, was
  the visible case). `processJob` now accepts either a string or an object, and parses inside
  the try so a bad payload goes through normal retries. Jobs stuck since the move are re-queued
  on the next restart and run late. No bump: no intended behavior change.

---

## 3.9.2 — 2026-10-24

Provenance: written alongside the work.

### Fixed
- **Moving a story's rating across the mature threshold crashed with `cfg is not defined`.**
  The rating-change confirmation in `handleManageModalSubmit`, restored in f029459
  (2026-09-24), read its strings from a bare `cfg`. That branch of the dispatcher never
  declared one: its five sibling branches each open with `const cfg = state.cfg;`, and the
  nearest declaration is block-scoped to the settings branch sixty lines above, so the
  reference was a `ReferenceError` from the day it shipped. The block runs only when
  `crossesBarrier` is true, which is why every other metadata save was fine and this went
  a month without being seen. The throw landed before the confirm prompt was sent, so the
  new rating was never staged and nothing reached the database: the admin got
  `errProcessingRequest`, the story kept its old rating, and there was no way at all to move
  a story across the threshold from Manage. `state.pendingRatingChange`, set one line
  earlier, is read only by the confirm button that never rendered, so it sat inert until the
  panel closed and never leaked into a save. Reported from the Bagginshield Book Club server
  on 2026-10-24.

---

## 3.9.1 — 2026-10-13

Provenance: written alongside the work.

PATCH. The finalize preview now shows an entry's images, from the same assembly code that
builds the saved entry. LeeAnn approved 3.9.1 on 2026-10-13.

### Fixed
- **The finalize preview shows real images, on the page they belong to.** The preview had
  never shown images: it built its own copy of the entry text and put a "📎 caption" line
  wherever an image went, so the shared gallery code had no image links to show. 3.9.0's
  per-page images made the gap obvious.
- **The preview's image gallery restarts on each text page.** Turning the preview's text page
  kept the old image-page position, unlike `/story read`.

### Changed
- **Preview and confirm build the entry with one function, `assembleEntryContent`.** The two
  separate loops over the writer's posts are now one. Each call passes how to link an image:
  the preview links the writer's own upload in the turn thread (still freshly signed), and
  confirm forwards to the media channel and links that copy, so forwarding still happens exactly
  once, on confirm. Preview-only markdown stripping still runs after assembly, and mentions
  still resolve once in the preview and get reused on confirm (see
  `docs/plans/completed/PLAN-mention-display-text.md`). The reasoning comment in
  `doFinalizeEntry` is updated to match. A side effect: with no media channel set, the preview
  now leaves image posts out, matching what confirm saves, instead of showing "📎" lines for
  images that would never be saved.
- **Images ◀ ▶ handling shared via `stepImagePage`** in `_entryRenderer.js`. Read and preview
  each had their own copy, with the 4-per-page size hardcoded.
- **The media-channel lookup is one helper, `getMediaChannel`,** used by both preview and
  confirm.

### Removed
- **`collectMessageParts`** (`_writeFinalize.js`, re-exported from `write.js`). Nothing called
  it, and `assembleEntryContent` is now the one place that turns posts into entry text.

---

## 3.9.0 — 2026-10-12

Provenance: written alongside the work.

MINOR. Images in entries stop going dark. Discord's attachment links have been signed and
expiring (about 24 hours) since late 2023, and entries store the media-channel link, so every
place an image was shown from that stored link broke a day after posting. The image itself is
safe in the media channel; only the link goes stale. Also a placement fix for the Manage
Entries delete/restore message. LeeAnn approved 3.9.0 on 2026-10-12.

### Changed
- **Thread posts now show images inline.** `postThreadEntry` used to put the whole entry in
  text embeds, so an image appeared only as a caption link, never as a picture, and the link
  expired a day later. It now splits the entry at each image (`splitAtImages`) and posts each
  one as its own message with the file re-uploaded (`attachment://`), so the picture sits where
  the writer placed it and belongs to that message, which Discord keeps working. The caption
  shows as the embed text unless it is just the file name. Stored links are refreshed before
  the upload, so this also works for edit reposts and skips of old entries. If an upload
  fails, the link is posted as text instead, so no piece of the entry is lost.
- **`/story read` shows each image on the page its text is on.** `buildEntryPages` attached
  every image in an entry to the entry's first page, so in a long entry a picture showed up
  before the text it went with. Each page now carries the images linked in its own text.

### Fixed
- **`/story read` images no longer break after a day.** The read view passed stored links
  straight to `setImage()`. It now swaps them for freshly signed ones via the new
  `withFreshAttachmentUrls` helper in `_exportImages.js`, which wraps the
  `refreshAttachmentUrls` call export already used. Display copy only: the edit session still
  gets the stored content.
- **Manage Entries delete/restore confirmation now appears where you're looking.** The success
  message was set as the panel message's text, which Discord renders above the embed, so the
  only visible change was the button state. It is now a separate ephemeral message below the
  panel. Delete still has no confirmation step by design: it is a soft delete, undone with
  Restore Entry, and the message says so.

---

## 3.8.5 — 2026-10-12

Provenance: written alongside the work.

PATCH. Two small fixes to what lands in the story thread, plus the media-label fix that was
sitting in Unreleased. LeeAnn approved 3.8.5 on 2026-10-12.

### Fixed
- **Media channel image posts now show the server's story and turn numbers.** The label on
  each image `doFinalizeEntry` forwards to the media channel (`txtMediaPostLabel`) was filled
  with the database `story_id` and `turn_id`, which mean nothing to admins. It now uses the
  story's `guild_story_id` and the turn number shown everywhere else (the count of turns with
  a confirmed entry, as in `/story edit`, plus one for the entry being finalized). The config
  string's token changed from `[turn_id]` to `[turn_number]`. Posts already in media channels
  keep their old numbers.
- **The next turn's announcement no longer lands between the pages of a long entry.**
  `doFinalizeEntry` started the next turn before posting the finished entry, and `NextTurn`
  posted its turn-start line (`txtStoryThreadTurnStart`) without waiting, after refreshing the
  status post. The entry's pages were sent one by one meanwhile, so on any entry longer than
  one page the turn-start line usually landed right after page 1. `NextTurn` now takes a
  `deferAnnouncement` option and hands back an `announce(connection)` function instead of
  posting, and `doFinalizeEntry` runs it after the last page. Every other `NextTurn` caller
  posts no entry and is unchanged. Quick mode confirm has the same shape but is left alone
  because its entries never exceed one page. Side effect: the deferred announcement now runs
  on the pool connection instead of the finalize transaction's connection, which had already
  been released by the time the unwaited announcement used it.
- **Story creators are now added to their story thread.** `handleJoinConfirm` added joiners
  to the thread, but `CreateStory` built the thread and never added the creator, who is the
  story's first writer. `CreateStory` now adds them after the story is committed.

---

## 3.8.4 — 2026-10-08

Provenance: written alongside the work.

PATCH. One user-visible bug fix in the edit flow, plus a boundary-drift fix in the same handler.
LeeAnn approved PATCH on 2026-10-08.

### Fixed
- **Saving an edit page no longer deletes the paragraph break at its seam.** Long-standing:
  `chunkEntryContent()` splits edit pages after a `\n\n` and keeps that break at the end of the
  page, but the modal value comes back trimmed (by Discord and by `sanitizeModalInput`), so
  `handleEditModalSubmit` spliced the page back in with the break gone and two paragraphs ran
  together. Opening and saving a page with no changes was enough. Because reopening the editor
  re-chunks from scratch, each save could land the seam on a different break, which is why
  repeated edits to the same turn kept producing new joins. New `restoreChunkEdges()` in
  `utilities.js` puts the page's original leading/trailing whitespace back before the splice.
  The single-newline and word-boundary fallback splits had the same problem (glued lines and
  words) and are covered by the same fix. Entries already damaged stay damaged and need fixing
  by hand.
- **Edit page boundaries no longer drift after saving a page with a mention in it.** The
  command-path boundary update measured the raw modal value, but what gets stored is the text
  after mentions are resolved to display names, so the later pages' start/end were off by the
  difference. It now measures the stored text.

## 3.8.3 — 2026-10-04

Provenance: written alongside the work.

PATCH. "Teen or Lower" renamed to Ratings Filter throughout, and the Hub broadcast gained a length
guard plus a permanent opt-out notice. Two contained fixes and one rename. LeeAnn approved PATCH on
2026-10-04; announcements gain a visible line, which is what moves the number at all. The rename was
recorded as no-bump when it landed earlier the same day and is absorbed here, per the Versioning
Policy's rule that the next version's entry takes up the Unreleased section.

### Changed
- **"Teen or Lower Only" is now "Ratings Filter".** LeeAnn, 2026-10-04, while editing the Hub
  changelog post: she had written the feature up as a Ratings Filter, which read better than the
  name it actually shipped under, so the bot follows the post rather than the other way round.
### Removed
- **`lblSetupTeenOrLowerOnly`, `txtSetupEmbedDescTeenOrLowerOnly`, `cfgTeenOrLowerOnly`,
  `lblHelp8TeenOrLower`, `txtHelp8TeenOrLower`.** **Why:** renamed, not deleted — see the Added
  entry below for where each went. Recorded as a Removed plus an Added rather than a Changed,
  because the name you will search for later is the old one.

### Added
- **`lblSetupRatingsFilter`, `txtSetupEmbedDescRatingsFilter`, `cfgRatingsFilter`,
  `lblHelp8RatingsFilter`, `txtHelp8RatingsFilter`** — the same five keys under the feature's new
  name, one-for-one with the Removed list above and in the same order.

### Changed
- **Two label values follow the rename.** `lblSetupRatingsFilter` is "Ratings Filter" (was "Teen
  or Lower Only") and `lblHelp8RatingsFilter` is "🚦 Ratings Filter" (was "🚦 Teen or Lower Only").
  The two descriptions needed no edit, since neither contained the old name — and
  `txtSetupEmbedDescRatingsFilter` ("Enable to remove Mature and Explicit as Rating options")
  earns its keep more now that the label no longer says what the switch does.
- **The setup panel's save confirmation reads its label from config instead of a literal.**
  `_storyadminSetupSave.js` had "Teen or Lower Only" hardcoded in the saved-settings summary, so
  the rename would have left the old name visible there. It now uses `lblSetupRatingsFilter`,
  which that function already has in `state.cfg`. **Its neighbours in that same summary are still
  hardcoded** ("Media channel:", "Admin role:", "Hub announcements:", "Weekly roundup:") — that is
  a pre-existing gap against the Zero Hardcoding standard, left alone here rather than widened
  into an unrelated sweep. Filed in `docs/TODO.md` instead, at LeeAnn's request, along with a
  second hardcoding site found the same day: the creation announcement's turn-length label
  (`'No Timer'` and a hardcoded `h` unit where `txtHrs` exists), which folds into the
  formatDuration sweep already listed there rather than becoming its own item.
- **Internal identifiers renamed to match**, none of them user-visible: the panel state field
  `teenOrLowerOnly` → `ratingsFilter` (21 sites) and the toggle's customId
  `storyadmin_setup_toggle_teenorlower` → `storyadmin_setup_toggle_ratingsfilter`. A setup panel
  left open across the deploy has a stale customId on that one button, which will no longer route;
  the panels are ephemeral and reopening fixes it.
- **Migration `025_rename_teen_or_lower_to_ratings_filter.sql`** renames the five keys in place
  rather than letting the config sync insert fresh rows. Without it the old rows would be
  unreachable but still present (`sync-config.js` inserts and updates, never deletes), and more
  importantly a guild's *own* saved `cfgTeenOrLowerOnly` row never appears in any config file, so
  a server with the filter switched on would have silently reverted to off: `getConfigValue` on a
  missing key returns the key name, and `'cfgRatingsFilter' === '1'` is false. Renaming in place
  carries the saved value across. Safe because migrations run before `sync_config` on boot, so no
  row under the new name exists yet to collide with the unique key on (config_key, guild_id).
  - LeeAnn, 2026-10-04, when the orphan-row risk was put to her as a reason to keep the old key
    names: "No one but me uses this bot, no there's nothing affected. Let's make the config values
    consistent for future clarity."
- **Recorded as no-bump when it landed**, as a wording adjustment under the Versioning Policy, then
  absorbed into this PATCH when 3.8.3 was cut the same day. Current-state docs follow the new name;
  the shipped 3.6.0 and 3.7.0 entries below, `docs/plans/`, and the struck `TODO.md` item keep the
  old one, because they record what the feature was called at the time.

### Added
- **`txtHubAnnouncementOptOut`** — the opt-out notice that rides along on every Hub broadcast as a
  second embed, so it no longer has to be pasted into the announcement body and counted against the
  body's own 4,096-character budget. Value is July's wording verbatim ("Changelog announcements from
  the Round Robin Hub Server are rare, but you can disable them via `/storyadmin setup`."), which
  shipped once already in `public/2026-07-15-v2.6.0-v3.1.2.md`. It is a second embed rather than the
  embed's footer slot because footer text does not render markdown, so the `-#` subtext and the
  inline code span would have shown up literally. **Untested in Discord** — that caveat applies to
  the second embed's rendering as much as to the 3.8.0 markdown work.
  - LeeAnn, 2026-10-04: "I didn't feel great about removing the footer either. I'm considering
    having that tack on as a second embed... We can make it a constant thats always tacked on."
- **`EMBED_DESCRIPTION_LIMIT` (4096) and `EMBED_MESSAGE_TOTAL_LIMIT` (6000) in `broadcast.js`** —
  module-local, matching the convention in `story/_groundRules.js` rather than introducing a shared
  limits module for two values.

### Fixed
- **An over-long Hub announcement was silently truncated, with nothing logged.** `sendBroadcast`
  built its embed with `.setDescription(ANNOUNCEMENT.slice(0, 4096))`, so anything past the limit
  was dropped on the floor and the send reported success. That slice is also what suppressed the
  one error that would have been loud: `@discordjs/builders` validates a description at 1–4,096
  (`node_modules/@discordjs/builders/dist/index.js:185`) and would have thrown. It now logs the
  character count on every run and aborts before sending anything if the body or the whole message
  is over, returning `{ sent: 0, skipped: 0 }`. The abort is flagged `hub: true` so it reaches the
  hub log channel — "refusing"/"aborted" matches none of the `HUB_LOG_PATTERNS` in `utilities.js`.
  **Why this matters more here than elsewhere:** the host offers no console, so
  `helper/broadcast.js --dry-run` cannot be run at all, and a broadcast is a one-shot send to every
  configured server that cannot be taken back. Arming and restarting is now effectively the dry
  run: the startup log either states the count or states how far over it is and that nothing went.
- **Not fixed, same bug:** `privacy-policy.js:65` has the identical silent
  `POLICY_TEXT.slice(0, 4096)`. Left alone deliberately — out of scope for this change, and the
  policy text is nowhere near the limit. Worth doing when something else touches that file.


## 3.8.2 — 2026-10-04

Provenance: written alongside the work.

PATCH. Inline navigation on the help pages, the Ground Rules embed polished after testing on the
host, and the help reader split into its own file. Two contained additions plus a refactor with no
behaviour of its own. LeeAnn chose PATCH over MINOR on 2026-10-04: a recommendation of 3.9.0 was
put to her on the grounds that navigation changes how a reader moves through twelve pages, and she
judged the batch closer in size to 3.8.1, which carried the comparable shared writer panel.

### Added
- **Inline navigation on the help pages.** LeeAnn, testing the 3.7.0 help revamp on the host:
  "they are missing inline navigation, forward and back." Every page now carries the contents
  select menu with a Prev/Next row under it, and a page change edits the message in place so the
  content appears to reload in the same embed.
  - The real defect was the old flow, not the missing buttons. `handleHelpSelect` called
    `deferReply`, so a selected page arrived as a *separate* ephemeral message — which is why a
    page could never carry controls: it was never the message the menu lived on, and a reader
    browsing five pages collected five messages. It is `deferUpdate` + `editReply` now, the
    pattern `story_join_privacy_` already used.
  - No new config keys. The buttons reuse `btnPrev`/`btnNext` in Secondary style, disabled at the
    first and last page, which is exactly how `/story list` paginates — so help navigation looks
    and behaves like the pagination a reader has already met.
  - `/mystory help` and `/storyadmin help` render through the same builder, so they carry the
    controls too. Both used to land the reader on a single page with no way on at all.
  - The contents page keeps the menu alone. "Next" from a table of contents has no obvious
    destination, and the first page is one click away. The current page is marked selected in the
    menu, which with Prev/Next driving the embed is the only thing on screen saying where you are.
  - The "set me up first" notice still appears on the first view, but is cleared once a page
    opens: in-place editing would otherwise pin it above every page the reader browsed.

### Changed
- **The help reader moved out of `faq.js` into a new `help.js`.** Adding the navigation pushed
  `faq.js` to 580 lines against the repo's 500-line standard, and it was already at 507. The
  division is by consumer rather than by size: `faq.js` keeps the help *content* — page
  definitions, renderer, and the Hub FAQ forum sync — and `help.js` owns the one consumer that is
  interactive. The forum sync posts a static thread per page and must never acquire the controls,
  which is the clearest sign the two belong apart. 407 and 183 lines respectively.
  - `buildPage()`'s `withNav` flag became a general `extraKeys` option, so the renderer no longer
    knows what a nav control is while the page's config still loads in one query —
    `getConfigValue` is one query per call with no cache, so a second round trip per page view
    would have bought nothing.
  - The emoji-strip regex that the select labels and the forum thread names both need was
    duplicated in two places; it is now one exported `stripLeadingEmoji()`.
  - `EMBED_COLOR` is exported rather than copied, since `help.js` builds the contents embed.
- **The reader-facing Ground Rules embed lost its subtext line and a blank line.** Both found by
  LeeAnn testing 3.8.0 on the host, 2026-10-04.
  - The line under the title was `txtGroundRulesDesc` — "Select rules for story tone and writer
    conduct." That is instruction text for the picker in the story metadata modal, where the key
    still earns its place; a reader looking at a story's rules on the status post, the join panel
    or the change notice is not selecting anything. Removed from the embed, and dropped from the
    two cfg fetch lists that had been extended only to supply it.
  - The change notice joined its lead line to the rules with a blank line. A heading brings its
    own space above it, so that read as a doubled gap. One newline now.
  - Each rule's label dropped from h2 to h3. At h2 the labels rendered larger than the embed's
    own title sitting above them.
  - The border is `cfgGroundRulesColor` (new, `#ED4245`) instead of the hardcoded blurple, so all
    three sites share one colour and LeeAnn can change it without a deploy. The change notice gave
    up its own green for it — it is a Ground Rules embed like the other two, and its lead line
    already says the rules changed. Stored as `#RRGGBB`, matching `cfgWeeklyRoundupColor`, the one
    colour that was already in config.
- **The three admin help pages take an "Admin —" prefix and the third one finally says what it
  holds.** LeeAnn, 2026-10-04, on the old `txtHelp10Title`: "Other Admin Commands ... its not
  descriptive" — and it wasn't, since the page holds the Story and User Management Panels, Delete
  a Story, and Sweep a Departed Writer. The prefix is hers, and it groups the trio in the contents
  menu, which nothing previously did.
  - `txtHelp8Title`: "🔧 Server Admin Options" → "🔧 Admin — Server Setup"
  - `txtHelp9Title`: "🎛️ Story Admin Options" → "🎛️ Admin — Story Settings"
  - `txtHelp10Title`: "⚙️ Other Admin Commands" → "🛠️ Admin — Managing Stories & Writers"
  - Em dash and ampersand to match the rest of the set ("📝 Create a New Story — General Options",
    "📚 Find & Join a Story"); LeeAnn's instruction was "just be consistent, whatever's already
    used".
  - **Known tradeoff, her call 2026-10-04.** She first proposed "Admin - Server Admin Setup" and
    "Admin - Story Admin Setup", keeping the permission-level names in full, and those match the
    setup panel's own tab labels exactly (`btnSetupTabServer` is "Server Admin",
    `btnSetupTabStory` is "Story Admin"). That argument was put to her; she chose the shorter
    titles anyway. So the help titles no longer echo the tab names an admin sees on the panel — if
    that ever reads as a mismatch, restoring the longer pair is a two-value change and nothing in
    code depends on the wording.
  - The emoji on the third page changed from ⚙️, which was already on `txtHelp5Title`
    ("⚙️ Managing a Story") and on that page's own "⚙️ Story Management Panel" heading.
  - These titles are also the Hub FAQ forum thread names, so those three threads are renamed by
    the next deploy sync. The sync deletes and reposts every thread, so nothing is orphaned.
- **`txtHelpPageGone` no longer tells the reader to reopen a menu that is still on screen.** It
  read "Use `/story help` to open the menu again", which was true when a stale selection left the
  reader with nothing. The navigation above keeps the controls on that error path deliberately, so
  the menu is right there: it now reads "That help topic has moved. Pick another from the menu
  below." Found and fixed in the same change that made the old wording wrong.


## 3.8.1 — 2026-10-04

Provenance: written alongside the work.

PATCH. Extend Deadline now refreshes the pinned status post, `/storyadmin user` shows the same
panel `/mystory manage` does, and two copy lines were reworded. Small, contained fixes plus one
panel brought in line with the rest of the app. Proposed and signed off by LeeAnn 2026-10-04.

### Fixed
- **Extend Deadline left the pinned status post showing the old deadline.** It is the only turn
  action that edits a turn in place — Skip, Designate Next and Reassign all go through `NextTurn`,
  which refreshes the status post itself, and Pause/Resume refreshes it from
  `_managePauseResume.js` — so `_manageTurnActions.js` never called `updateStoryStatusMessage` at
  all. After an extension the post kept the pre-extension deadline until the next turn started,
  while the admin's own panel and the rescheduled timeout job both had the new one. Now refreshed
  after the job reschedule.

### Changed
- **The last three copies of the turn deadline and reminder arithmetic moved onto the helpers.**
  3.8.0 introduced `turnEndTimeFunction()`/`turnReminderOffsetMs()` as the single definition of
  each, but only converted `story/_turn.js` and `announcements.js`. `story/_managePauseResume.js`
  still spelled out all three — the resumed turn's deadline, the percentage reminder and slow
  mode's flat-hours reminder — so "one definition each" was not yet true. It is now. No behaviour
  change.

- **`/storyadmin user` is the same panel as `/mystory manage`.** LeeAnn, 2026-10-04: "storyadmin
  user needs to be brought in line with the rest of the app." Both panels stage the same three
  settings behind the same Save, but the admin one was still a four-field embed with its buttons
  in three rows below — the exact layout the writer's panel moved away from in 3.7.0, because
  `inline: true` is a hint the client may ignore and on a narrow screen the fields stack into
  eight lines of label over value with nothing tying a button to the field it edits.
  - `story/_writerPanel.js` (new) holds `buildWriterPanel(state, cfg, mode)`. Only the labels,
    the customId prefix and the bottom action row differ between `'self'` and `'admin'`;
    everything else is built once. Both panels keep their own customIds, so index.js's routing is
    untouched. `buildMyStoryManagePanel` survives as a one-line wrapper so the existing call
    sites and the panel test read as they did.
  - Pause/Unpause is Secondary in admin mode, where it was Danger and Success. Same rule LeeAnn
    set on the writer's panel: it is reversible in both directions and shares one button slot, so
    colouring it makes Restore read as destructive too. Remove stays the only red.
  - The panel-level Close button is gone, for the reason Cancel came off the other panels — the
    panel is ephemeral, so Discord's own Dismiss already does it. Cancel stays on the three
    confirm prompts, where it means "go back to the panel".
  - Those three confirm prompts and every terminal message on that panel are now
    `finalMessage()` containers rather than embeds. Not cosmetic: Components V2 is per-message and
    one-way, so once the panel sets that flag, an `editReply` carrying `content` or `embeds` on
    the same message is rejected outright.
- **The `/story ping` reference moved to Story Creator Commands and names its options.** It was
  listed under 📖 Story Commands as "Ping all writers in a story", among the commands any writer
  can run — but ping is creator-or-admin only, so it was in the wrong section, and neither option
  was documented. LeeAnn's copy, 2026-10-04. Written `(message)` and `(include_paused)` per that
  page's own convention, where square brackets are required and parentheses optional.

### Removed
- **`btnManageUserClose`** (`config_storyadmin.sql`) — labelled the `/storyadmin user` panel's own
  Close button, which is gone per above. `sync_config` only INSERTs missing and UPDATEs changed
  keys, so already-deployed guilds keep an inert row for it.

- **The turn-announcement creator tip points at turn management.** `txtStoryThreadCreatorTip`
  ended "to add a summary, tags, and adjust settings at any time"; it now ends "to manage turns
  and adjust settings at any time". LeeAnn, 2026-10-04.


## 3.8.0 — 2026-10-04

Provenance: written alongside the work.

MINOR. Ground Rules finally show the description an admin wrote, wherever a reader sees them.
Three status-post fields that could exceed what Discord accepts are capped. The two story-feed
announcements stop misreporting a turn's deadline, and every turn deadline and reminder offset in
the engine now comes from one place instead of five. Editing a story's turn length says plainly
that the turn in progress keeps its own. Proposed and signed off by LeeAnn 2026-10-04. Absorbs the
help copy second pass that was sitting in Unreleased, which does not bump on its own.

### Changed
- **A second pass over the help copy**, LeeAnn reviewing the pages as they render in Discord
  rather than as a document, 2026-10-02 and 2026-10-03.
  - Ground Rules addressed a reader and a story creator with the same "you" in one paragraph. It
    now breaks after "before they join." and the second paragraph starts "Story creators can
    choose...".
  - Reading a Story: "The story read interface will remember" lost its product name.
  - Editing an Entry: "and pick one" trimmed, and an em dash that was doing a relative clause's
    job became "that appears on the first page of each entry."
  - Entries Split Across Pages: the old sentence implied the reload was automatic. It now says to
    save and close the edit tool, then reopen.
  - Managing Your Participation listed the three buttons but none of the three staged settings,
    so a reader had no idea `/mystory manage` was where a pen name gets changed. It now names
    both, with the settings first.
  - Configure Story Channels: each bullet's subject is bolded, and the three text-heavy
    descriptions are separated by blank lines. The Story Admin Role description became a bullet
    so both children of Setup indent alike.
  - Other Admin Commands: the parenthetical role line on each command is now `-#` subtext rather
    than body text.
  - Every command is in backticks. Five were bare, including one in the admin pages' footer.
- **The two manage panels describe their own buttons.** `txtManageUserPanelSaveNote` and
  `txtMyStoryManagePanelDesc` both now open with what Save applies, then name what does not wait
  for it — Pause/Restore/Remove on the admin panel, Pass/Pause/Resume/Leave on the writer's own.
  The previous writer-panel text mentioned only notifications and privacy, omitting the pen name,
  and the admin text led with the immediate actions rather than with Save.
- **The Ground Rules change notice lost its emoji and its token.** `txtGroundRulesChangedNotice`
  was `🤝 **Ground Rules updated for this story:** [ground_rules]`, where the token was the old
  quoted label list. The list now renders as a block beneath, and the embed title already carries
  the emoji, so the string is just the lead line. `txtGroundRulesChangedNoticeNone` likewise drops
  the emoji.
- **Editing a story's turn length now says that the turn in progress keeps its own.** A turn's
  deadline is written once, when the turn starts, so a length edit has always landed on the next
  turn rather than the running one — nothing told the creator that. Deliberately left as is rather
  than made retroactive: shortening the length would otherwise end the live turn the instant Save
  landed, which is messier than leaving it to the creator (LeeAnn's call, 2026-10-04). The save
  confirmation now carries `txtManageTurnLengthLiveTurnNote`, naming the new length, the running
  turn's actual deadline, and the two buttons that can move it. Nothing in it is typed in: the
  length is the staged value, the unit word is `txtHrs` (which already existed and was used
  nowhere), and the button names are `btnManageTurns` and `btnTurnExtend`. Shown only when the length
  changed and a turn is genuinely running, so slow mode and `/story add` never see it.
- **Turn deadline and reminder arithmetic has one definition each.** `turnEndTimeFunction()`
  already existed but was bypassed in three of the five places that needed it, and the reminder
  offset was spelled out in full three times — once for the job row and twice for a notification
  token — so confirming they agreed meant comparing them character by character.
  `turnReminderOffsetMs()` (new) is now the only place that calculation lives, and it is the one
  place that knows slow mode's `reminder_timing` is flat hours rather than a percentage.

### Fixed
- **Ground Rules never showed the description an admin wrote.** A rule is authored as a label
  plus a description, and until now the only place the description was ever visible was the
  checkbox picker inside the story metadata modal — which no reader opens. The status post, the
  join panel and the change notice all called `resolveGroundRuleLabels()`, which throws the
  descriptions away, and rendered a quoted comma-joined list of bare labels. So the rules a
  writer agrees to on joining were labels with no content behind them.
  - `resolveGroundRules()` (new) returns the whole `{ label, description }` rules in stored
    order; `resolveGroundRuleLabels()` is now a thin map over it, kept for the compact displays
    (the add/manage panel summary, the Ground Rules confirmation screen) that have no room for
    descriptions.
  - `formatGroundRulesBlock()` and `buildGroundRulesEmbed()` (both new) are the single renderer
    behind all three reader-facing sites, so they cannot drift apart again. Each rule is an h2
    heading carrying the bullet, with the description as `-#` subtext on the next line, under the
    `🤝 Ground Rules 🤝` title and the same `txtGroundRulesDesc` line the add/manage panel shows.
  - On the status post the rules are their own embed and the old metadata field is gone. On the
    join panel they are their own embed rather than a field, because ten labels plus descriptions
    will not fit an embed field's 1024. The change notice uses the same builder with its own lead
    line as an intro.
- **Three status-post fields could exceed what an embed accepts and take the whole post down.**
  Each has a modal input cap larger than the render cap it is written into, and `EmbedBuilder`
  throws rather than truncating — which aborts `updateStoryStatusMessage` entirely, so the pinned
  post silently stops updating for that story.
  - The writer list had no cap at all. Around thirty writers pushed the field past 1024. It now
    caps at 512, with `…and N more` appended to the last name it kept (not on a line of its own,
    which would read as another writer, and `-#` subtext does not render in a field value). The
    inactive roster and the legend are reserved out of the budget first, so they always survive.
  - Other Relationships accepts 1000 in the modal against a field limit of 1024. Capped at 512 on
    render.
  - The story title accepts 500 against an embed title limit of 256. The title itself is now
    clamped to whatever the story id and rating badge around it leave free, so those survive
    instead of being cut off the end.
  - Maxed out, a status post now comes to roughly 5,500 of the 6,000 characters Discord allows
    across one message's embeds.
- **The two story-feed announcements reported the wrong turn deadline.** The writer-joined and
  story-now-active posts computed it as `started_at + story.turn_length_hours` instead of reading
  `turn.turn_ends_at`, so after anything that moves a turn's real deadline — an admin Extend, a
  Pause and Resume, or a turn-length edit — they disagreed with both the pinned status post and
  the moment the turn actually times out. Both now read the stored deadline.
- **A turn's deadline was computed twice, a few hundred milliseconds apart.** `NextTurn` worked
  out `turn_ends_at` for the row it inserts, then worked it out again from a fresh `Date.now()`
  for every timestamp it shows the writer — with thread creation and several queries in between.
  The welcome message, the DM or mention, the quick-mode feed post and the thread activity line
  were therefore all slightly ahead of the deadline the engine enforces. Computed once now and
  passed down.

### Added
- **`txtStatusWriterListMore`** (`config_turn.sql`) — `…and [count] more`, the overflow marker on
  a capped writer list.
- **`txtManageTurnLengthLiveTurnNote`** (`config_storyadmin.sql`) — appended to the save
  confirmation when a turn-length edit lands while a turn is running. LeeAnn's wording, and both
  button names are substituted from `btnManageTurns` and `btnTurnExtend` rather than typed in, so
  renaming either button renames it here.


## 3.7.1 — 2026-10-03

Provenance: written alongside the work.

PATCH. Fixes the /story add "Edit Story Settings" modal that would not open, makes turn length
accept the text the modal pre-fills, makes settings-modal validation errors dismiss themselves
and say what the field accepts, and fills logging gaps on those modals. Small, contained fixes
with no new feature. Proposed and signed off by LeeAnn 2026-10-03. Absorbs the Hub FAQ welcome
that was sitting in Unreleased.

### Changed
- **Turn-length and delay-start validation messages now say what the field accepts.** Typing
  "five days" got "Turn length must be at least 1 hour." in the manage modal and "must be a
  number" in /story add, neither of which told the writer what to type. LeeAnn approved the copy
  2026-10-03. `txtManageValidationTurnLength` is reworded to list the accepted formats and the
  1-hour floor, and `/story add` now uses it instead of `txtMustBeNo` for turn length. A new key,
  `txtAddValidationDelayHours`, covers delay start, which is optional and may be 0 so the 1-hour
  floor does not apply. `txtMustBeNo` still serves the writer-count fields, which really are
  plain numbers.

### Added
- **A Hub-only welcome at the top of the Overview post in the FAQ forum.** `txtHelpOverviewFaqIntro`,
  LeeAnn's text, 2026-10-02. The contents menu of `/story help` opens with `txtHelpTocIntro`, which
  points at the Hub by invite link, but the forum sync posts the twelve pages and never the contents
  menu, so a reader arriving in the Hub's FAQ forum met no welcome at all. This one names the Hub's
  own `#storybot-support` channel, which is why it cannot simply be added to the Overview page: a
  channel mention resolves only in the guild that owns the channel, so in any other server it would
  render as a dead `#unknown`.
  The mechanism is a `faqIntroKey` on the page definition, prepended by
  `buildPage(conn, guildId, pageDef, { forFaq: true })`, which only `syncFaqPosts` passes. Overview
  is the only page that has one. Note for whoever touches this next: `test/faqPages.test.js` covers
  the rendering both ways, but nothing fails if that one call in `syncFaqPosts` loses its flag.
- `cfgHubSupportChannelId` (`1498673028203286684`), joining the other `cfgHub*ChannelId` values in
  `config_system.sql`, and substituted into help text as `[hubSupportChannelId]`.

The Hub welcome landed after 3.7.0 merged but before the bot was restarted, so it ships with
this release rather than as a change to 3.7.0.

### Fixed
- **"Edit Story Settings" on the /story add panel failed to open.** `lblNoWriters` was 47
  characters and Discord caps a modal text-input label at 45, so `TextInputBuilder.setLabel`
  threw "Invalid string length" before the modal could show. Now `👥 Delay Start until # Writers
  (optional) 👥` (44), wording approved by LeeAnn 2026-10-03. `test/modalLabelLength.test.js`
  checks all six settings-modal labels against the limit.
- **Turn length rejected the text the modal itself pre-filled.** `formatDuration` writes
  "96 hours (4 days)" into the field but `parseDuration` only understood bare numbers and
  `d`/`h`/`m` suffixes, so any edit that kept the words failed with "Turn length must be at
  least 1 hour." (the manage-story settings modal) or "must be a number" (/story add). `parseDuration`
  now drops a trailing parenthetical, accepts commas and spelled-out units (days, hours, hrs,
  minutes, mins), and round-trips everything `formatDuration` produces.
- **Validation errors on the settings modals had to be dismissed by hand.** Ephemeral replies
  have no dismiss control of their own. New `replyValidationError()` in `utilities.js` sends the
  reply and deletes it after `cfgValidationErrorDismissSeconds` (default 30), and the
  settings-modal validations in `story/add.js` and `story/manage.js` use it. Other ephemeral
  validation replies elsewhere in the bot are unchanged.
- **Logging gaps on the add-story and manage-story modals.** `handleAddStoryModalSubmit` had no
  entry log, and neither file logged validation rejections or expired sessions. Now: entry
  (show:false), session expired (show:true), each rejected input with field and raw value
  (show:true, via `replyValidationError`'s `detail`), and the staged settings values (show:false).
  Rejection lines say "rejected", not "failed", because show:true lines containing "failed" or
  "error" are mirrored to the hub #logs channel and a user typo should not page the admin.


## 3.7.0 — 2026-10-01

Provenance: written alongside the work.

MINOR. The help system went from seven pages to twelve, reordered into the sequence a reader
actually follows, with a written overview at the front. Copy on every page is corrected, "Pass"
and "Skip" now mean one thing each throughout the bot, and admin access is widened to Manage
Server holders. Not MAJOR: nothing changes about what the bot does or how it is operated, and
the modal-panel paradigm 3.0.0 introduced is untouched. Proposed and signed off by LeeAnn
2026-10-01. Absorbs the setup-panel tweaks that were sitting in Unreleased.

### Changed
- LeeAnn 2026-09-29, setup panel minor tweaks: one more line break added after
  `txtSetupChannelsPermissionNote` at the top of the Server Admin tab; "Storybot Hub
  Announcements" and "Teen or Lower Only" toggle buttons changed from gray (`Secondary`) to blue
  (`Primary`); `txtSetupEmbedDescAdminRole` reworded ("only Discord server admins" → "only users
  with Manage Server permissions", matching what `hasTier1Access()` actually checks — Administrator
  also passes it, since discord.js's `PermissionsBitField.has()` defaults `checkAdmin=true`);
  `txtSetupEmbedDescRestrictedMedia`'s second sentence trimmed ("If the channel is not set" →
  "If not set").

### Added
- **`[hubInviteUrl]` now resolves in help page bodies, not just the contents page.** It was
  substituted only into `txtHelpTocIntro`, so a page that wanted to point a reader at the Hub had
  nowhere to put the link — which is what `txtHelpWritingThreadFeatures` needed for its
  one-divider-per-story suggestion. The substitution lives in `buildPage`, the single path all
  four readers of a help page go through (`/story help`, `/mystory help`, `/storyadmin help` and
  the Hub FAQ forum sync), and runs over body keys only: a title is a label, and
  `replaceTemplateVariables` also strips `{?...?}` blocks, which has no business running over text
  never written with a token in it. `renderEntries` stays a pure cfg-in/markdown-out function, so
  the substitution happens on the fetched copy rather than at render time. `buildPage` is exported
  now purely so a test can render a page end to end against a scripted connection.
- **Help pages are addressed by a stable `id`, not by their position.** Every entry in
  `PAGE_DEFS` gained an `id` (`find-join`, `writer-commands`, `admin-server-setup` …) and a new
  `pageById()` resolves it, throwing on an unknown id rather than returning `undefined`. Three
  things indexed the array positionally: `/mystory help` and `/storyadmin help` jumped to
  `PAGE_DEFS[6]` and `[7]`, the contents menu used the array index as each option's value, and
  `cfgFaqPostIds` stored Hub forum thread ids as a bare pipe-delimited list read back by index.
  That last one is why this had to come first: splitting or reordering any page shifted every
  later slot, so the next FAQ sync would have overwritten the wrong forum thread, silently and
  with no error — the same failure shape as the duplicate-post bug fixed on 2026-09-25.
- `cfgFaqPostIds` now stores `pageId:threadId` pairs. `parseFaqPostIds()` still accepts the old
  positional form and migrates it through a frozen `LEGACY_FAQ_PAGE_ORDER`, so an already-deployed
  forum keeps its threads instead of being abandoned and duplicated. The sync also deletes the
  thread of a page that no longer exists, which the positional format could not express.
- Help page 2 gained a **Section Break** section documenting `[[break]]` (`lblHelp2SectionBreak` /
  `txtHelp2SectionBreak`), which had no writer-facing coverage.
- `txtHelpPageGone`, shown when a reader opens a page from a contents menu built by an older
  deploy. **Wording not yet approved by LeeAnn.**
- `txtHelp9Title`, `txtHelp10Title` for the two pages split out of the admin page.
- **An Overview page**, first in the contents menu, from copy LeeAnn drafted during the review:
  what the bot does, what a turn looks like, and how a finished story is read or exported. It is
  three paragraphs of prose with **no section headings**, deliberately — her instruction was that
  it is a conversational introduction rather than the topical reference every other page is
  (`txtHelpOverviewHowItWorks`, `txtHelpOverviewWriting`, `txtHelpOverviewReading`).
- **Find & Join a Story is its own page** (`find-join`, `txtHelpFindJoinTitle`). It used to be the
  body of the page titled "Round Robin StoryBot Overview", which is how a page called Overview
  came to contain nothing but joining instructions.
- **Writing Your Entry is its own page** (`writing-your-entry`, `txtHelpWritingTitle`) — Normal,
  Quick and Slow modes, inline translations and section breaks. It was a *subsection* of Your
  Stories & Turns, which meant the thing a writer with an open turn is hunting for never appeared
  in the contents menu at all. It was also 1,777 of that page's 2,129 characters.
- `txtHelpTocIntro`, a short welcome on the contents menu itself, which previously showed a bare
  title and a dropdown. LeeAnn's wording, and it links the Hub server through the existing
  `[hubInviteUrl]` token.
- `renderEntries` now accepts an entry with `txt` and no `lbl`, rendering it as a lead paragraph
  above the page's first heading. Find & Join needs one: its opening text had carried a heading
  identical to the page title. `collectKeys` was pushing `entry.lbl` unconditionally, so such an
  entry would have put `undefined` into the key list handed to `getConfigValue`.

### Changed
- **The admin help page was split three ways**, following the setup panel's own permission
  tiers rather than cutting where the characters ran out: `admin-server-setup` (Server Admin
  Options), `admin-story-setup` (Story Admin Options) and `admin-commands` (Other Admin
  Commands). The single page had reached 4095 of Discord's 4096-character embed cap — one
  character of headroom. LeeAnn's rewritten copy would have come to ~4029, still fitting but
  with no room to edit. The three pages now render 1675 / 1620 / 861. Section keys keep their
  original `Help8` names: the prefix identifies the key, and renaming would orphan any guild's
  overriding row for no gain.
- Help copy across all ten pages updated from LeeAnn's review of the full rendered text, carried
  out over the week of 2026-09-25. Her wording throughout. Notable corrections of fact rather
  than style: Turn Thread Privacy is no longer labelled "(Normal Mode only)" — `story/_turn.js`
  creates turn threads for Normal *and* Slow mode; `/story help`'s command list was missing
  `add` and `tag` and is now alphabetised; `/story manage` is available to the story admin role,
  not just the creator and server admins; the Ground Rules limits are stated as the real ones
  (40-character label, 100-character description, 10 rules) read from `story/_groundRules.js`.
- **The two permission levels are now one definition each.** `checkIsAdmin` tested
  `Administrator` while the setup panel's tier-1 gate (`hasTier1Access`) tested `ManageGuild`, so
  a member with Manage Server but not Administrator could configure the server's channels and yet
  could not run `/storyadmin user`, `delete` or `sweep`. Both now resolve through a new
  `hasManageServer()` in `utilities.js`, and `hasTier1Access` delegates to it so the two cannot
  drift apart again. **This widens access on live servers:** anyone holding Manage Server without
  Administrator, and not in the Story Admin role, gains those three commands. Nobody loses
  anything — discord.js's `PermissionsBitField.has()` defaults `checkAdmin=true`, so an
  Administrator satisfies a Manage Server check. Raised and approved by LeeAnn 2026-10-01.
- `txtHelp8Footer` and `txtSetupNoRoleNote` updated to match: both said Administrator, which
  stopped being true with the change above. **Wording not yet approved by LeeAnn.**
- Both entry pickers now say which one the reader is looking at
  (`txtEditMyEntriesSelect`, `txtManageEntriesSelectEntry`). `/story edit` shows only your own
  entries and `/story manage` → Manage Entries shows an admin all of them; the pickers looked
  identical, which read as a bug.
- **The help pages are reordered**, which is what the stable ids above were a prerequisite for.
  The order is now overview, creating a story, story options and metadata, find and join, writing
  your entry, reading and editing, your stories, managing a story, the command reference, then the
  three admin pages. Reading and editing moved up to sit directly after writing your entry
  (LeeAnn, 2026-10-02), since reading back what the group has written is the other half of taking
  a turn, where your stories and managing a story are both about administering your participation. LeeAnn's reasoning, from the review: the old order opened with finding and
  joining, which assumes a reader who has walked into an already-active server, when the only
  person guaranteed to be reading on day one is whoever installed the bot. The order is asserted
  in full in `test/faqPages.test.js` — it is a decision, not an implementation detail.
- **"Pass" and "Skip" now mean one thing each.** LeeAnn's rule, 2026-10-01: *Pass* is what a
  writer does to their own turn, *Skip* is what an admin does to someone else's. Nineteen config
  strings changed across `config_turn.sql`, `config_mystory.sql`, `config_system.sql` and
  `config_storyadmin.sql`. The writer's own flow became Pass throughout (`btnSkipTurn`,
  `btnSkipConfirm`, `btnSkipDelete`, `btnSkipKeep`, `txtSkipConfirm*`, `txtSkipSuccess`,
  `txtStoryThreadTurnSkip`, the four turn-thread welcome bodies and more — keys keep their
  `Skip` names, since the name identifies the key). `txtMyPassConfirm` said "Pass your turn?…
  This will skip" in one sentence and now says pass twice. The admin-facing strings
  (`btnTurnSkip`, `txtTurnSkipConfirm`, `txtAdminSkipSuccess`, `txtManageTurnsDesc`) were already
  correct and are untouched. Two were judgement calls LeeAnn ruled on: a turn timeout and an
  admin confirming an action on another writer are both things done *to* a writer rather than
  *by* them, so both say Skip — which made `txtAdminMUActiveTurnWarning` change from "auto-pass"
  to "auto-skip", the one string that moved toward Skip rather than away from it.
- `txtHelp2WriteSlow` says turns end when "passed or finalized" rather than "skipped or
  finalized", matching the renamed button the writer is looking at.
- `txtHelp2WriteNormal` rewritten. It claimed "If your turn times out, all posts will be lost",
  which has never been true: `endTurnThread` (`story/_turn.js:347`) keeps a thread the writer
  posted in for 24 hours, renames it with a pending-deletion marker and offers a **Delete Now**
  button, and only deletes an untouched thread immediately. Draft thread preservation shipped
  2026-05-09 in `af7f7c5`; the sentence was written 2026-05-11 in `df44e84`, so it described the
  old behaviour from the day it was added and survived two years of edits. It was also wedged
  between the two halves of the sentence about how entries are compiled, and has moved to sit
  with the extension sentence, both being about running out of time.
- `txtHelp2Title` trimmed from "Your Stories & Turns" to "Your Stories", since taking a turn is
  now its own page.
- **Inline Translations and Section Break condensed into one Thread Features section**, written by
  LeeAnn 2026-10-02. Both described markup that behaves identically in every writing mode and
  neither was long enough to earn its own heading. The new section leads the Writing Your Entry
  page, ahead of Normal, Quick and Slow, because it is the part that is true whichever mode you
  are in. It also absorbs two things that were not documented anywhere: that a paragraph break
  needs a blank line, not a single newline (the export runs `marked` with `breaks: true`, so one
  newline is a `<br>` inside the same paragraph), and that markdown survives into the export,
  spoilers, quotes and `-#` subtext included (`story/export.js` pre-processes each before the
  markdown pass). The markdown sentence moved here out of Normal Mode, where it had always
  described behaviour common to all three modes.
- **Normal Mode expanded**, LeeAnn's text, 2026-10-02. It now says what happens to a timed-out
  turn in full — posts kept 24 hours so the writer can copy their work out and ask the creator
  to reassign the turn, which is a real one-click action ("↩️ Reassign to Previous" on the turn
  actions panel, `story/_manageTurnActions.js:118`, limited to the writer whose turn ended most
  recently) — and gives image handling its own paragraph, including how to get images onto a site
  like AO3, which the bot cannot do for you. The Delete Now button is deliberately left
  undocumented (LeeAnn: "the button is self explanatory and I think it's better to keep this at
  least somewhat concise").
- **`/mystory manage` rebuilt on Components V2**, matching the `/story add` and `/story manage`
  panels. It was the last panel still built as a classic `EmbedBuilder` and was simply missed when
  the others were converted — LeeAnn's words, 2026-10-01: "it got lost in the component upgrade
  the other panels got." The visible symptom was that its four `addFields` entries, all marked
  `inline: true`, rendered as eight stacked lines of label over value on her phone, with a fold
  screen opened — so not a width fallback, since `inline` is a hint a client may ignore outright.
  That is the general argument for the conversion: a `TextDisplayBuilder`'s layout is what you
  wrote, on every client. Each editable setting is now a `SectionBuilder` — its line of text on
  the left, the button that changes it on the right — which the old embed could not express at
  all: its three edit buttons sat in a row under all four fields with nothing tying one to the
  other. Status stays a plain line, because the button that would pair with it is Pause/Resume,
  and that acts immediately where the other three stage until Save.
  Converting the builder forced every later edit of that message to become V2 too, since the flag
  is per-message and one-way — the same chain that `handleSetupSave`/`handleSetupCancel` had to
  follow. Twenty-one `editReply` sites across seven handlers now go through `finalMessage()`,
  including the pass, pause and leave confirm prompts, which pass their button row as
  `finalMessage(text, [row])`. Three early returns in `handleMyStoryManage` stay plain content
  deliberately: they answer before the panel is built, so that message is still a bare deferred
  reply. The `catch` in the same function does not, because if the panel send itself threw the
  message may already carry the flag. Worst case is 22 components of Discord's 40, counted per
  nested node. New `test/myStoryManagePanel.test.js` covers the flag, the ceiling, the absence of
  `undefined`, the one-line-per-setting shape and the two state-dependent buttons, across every
  combination of writer status, active turn, pen name, privacy and notification preference.
  Button styling settled in the same pass (LeeAnn, 2026-10-02: "those button colours look good,
  blue is right for actions"). The three section accessories are `Primary`: each one does
  something — opens the pen-name modal, flips the notification mode, flips turn privacy — so blue
  is the colour of "change this setting". Save alone is `Success`. Pass My Turn and Leave Story
  are `Danger`, the two you cannot take back, while Pause/Resume stays `Secondary` because it is
  reversible in both directions and shares one button slot — colouring it would make Resume read
  as destructive. `test/myStoryManagePanel.test.js` asserts all four roles, so a later change to
  any of them fails the suite rather than landing unnoticed.
  The panel's **Cancel button is gone** (LeeAnn, 2026-10-02: "I've never understood the value of
  a cancel button when dismissing the post is right there and easier"). The panel is ephemeral,
  so Discord's own Dismiss message already did exactly what Cancel did, and the staged edits it
  discarded are overwritten by the next `/mystory manage` regardless. Cancel stays on the three
  confirm prompts, where it means "go back to the panel" rather than "close". **`/storyadmin setup` lost its
  panel-level Cancel in the same pass**, for the same reason and on the same instruction
  (LeeAnn, 2026-10-02: "yes pull the cancel from both"). Those two were the only panels that had
  one — `/story add` and `/story manage` never did. Removing it took `handleSetupCancel` and the
  `storyadmin_setup_cancel` route with it, and the `btnCancel` fetch it was the only caller of.
  Safe because `handleSetup` rebuilds that admin's `pendingSetupData` entry from the database on
  every open, so a panel dismissed with staged edits cannot leak a stale value into the next one.
  Cancel stays on the Ground Rules authoring flow, where it means "go back" rather than "close".
  **No version bump for this** (LeeAnn, 2026-10-01): it is an oversight being corrected rather
  than new work, and 3.7.0 has not been deployed, so it is part of what users first experience
  as 3.7.0.
- The section comments in `config_help.sql` no longer give page numbers. A key's `Help<N>` prefix
  is the page it was created for, not the page it renders on, and after this reorder most of them
  disagree — `Help1` content sits on pages 1 and 4, `Help2` on pages 5 and 6, `Help8` on 10, 11
  and 12. The comments name the key group instead, and keys added from here on are named for
  their page (`txtHelpOverview*`, `txtHelpFindJoinTitle`). Stale numbered comments are exactly how
  `ux_roadmap.md` came to document three commands that no longer existed.

### Removed
- `lblHelp1FindJoin` and `lblHelp2WritingYourTurn`. Both were section headings whose text became
  the title of the page split out around them, so keeping them would have rendered the page title
  twice — once as the embed title and again as its first heading. Their wording survives verbatim
  as `txtHelpFindJoinTitle` and `txtHelpWritingTitle`. Note that `sync-config.js` only inserts and
  updates, never deletes, so the rows stay in the `config` table of an already-deployed guild and
  are simply never read again.
- `txtPassSuccess`, a dead key. No `.js` file anywhere read it, and it duplicated
  `txtMyPassSuccess` word for word. Found during the Pass/Skip sweep.


## 3.6.0 — 2026-09-25

Provenance: written alongside the work.

MINOR. Ground Rules is a new user-facing feature, the `/storyadmin setup` panel was reworked
into two permission tiers and rebuilt on Components V2, and the story panel gained a third tab.
Not MAJOR: 3.0.0 was the introduction of the modal-panel paradigm, and this extends that
paradigm rather than replacing it. Proposed and signed off by LeeAnn 2026-09-25. Absorbs the
`guild_event` instrumentation below, which was itself no-bump work.

### Added
- `/storyadmin setup` split into two permission tiers, per `docs/TODO.md`'s design (LeeAnn,
  2026-09-22): escalation-capable fields (feed/media/restricted channels, admin role name) stay
  Manage-Server-only; roundup, changelog, and the two items below are reachable by any story
  admin. Same command, one panel — `handleSetup`'s flat refusal for non-Manage-Server users
  became "render the tier-2 panel" instead. Every tier-1 action re-checks live
  (`hasTier1Access()`), not just hides the button, since a customId can be replayed by anyone
  who saw the tier-1 panel.
- Ground Rules — per-story tone/conduct tags, server-defined vocabulary
  (`docs/plans/PLAN-panel-rework-and-ground-rules.md` Part 2). Authored as a paragraph-text field
  on the (now tier-2) setup panel, pre-filled with six approved defaults on an unconfigured
  guild; validated against the real 10-rule/40-label/100-description limits; a confirmation
  screen (Added/Removed-with-story-count/Renamed) gates any change that isn't a pure addition,
  and a detected rename migrates existing stories' selections rather than silently dropping them.
  Selected per story via a checkbox group on the shared Metadata modal (`/story add` and
  `/story manage`); displayed on the story status post, the join panel, and the Manage/Add
  panel's Metadata tab; a story-thread notice posts when a story's own selection changes (never
  on the server vocabulary edit). New `story.ground_rules` column
  (`db/migrations/024_story_ground_rules.sql`) and `cfgGroundRules` config key. Parsing/
  validation/diffing logic in new `story/_groundRules.js`, covered by
  `test/groundRules.test.js` (23 tests).
- Teen or Lower Only toggle (tier-2 setup panel, `cfgTeenOrLowerOnly`) — when on, the rating
  picker in `/story add`/`/story manage` offers only NR, G, and T. An M/E story's rating resets
  to NR the moment its metadata is next submitted after the toggle is turned on (M/E is no
  longer selectable to reaffirm it), routed through the restored rating-change confirmation
  below so that reset isn't silent. Supersedes the TODO.md item "Suppress rating display when no
  restricted channel is configured" — closed as superseded, see that file.
- Restored the rating-change confirmation flow. Built 2026-05-06 (`e281761`), deleted
  2026-07-01 (`eefc881`, "UX v3 — replace individual setting buttons with grouped modal panels")
  when that commit rebuilt the metadata UI and didn't carry the confirm/revert branches across.
  The approved copy (`txtRatingChangeConfirmTitle`/`Body`, `btnRatingChangeConfirm`/`Revert`) sat
  unused in `config_metadata.sql` the whole time. Restored in `story/manage.js`, adapted for
  Components V2 (the revert branch's old shape edited a message back to plain
  content/embeds/components, which is invalid once a message carries `IsComponentsV2`) and to
  fire for the Teen or Lower Only reset above, not just a manual barrier crossing. Manage-only,
  matching the original's `metaEntry.onSave` gate.

### Changed
- `commands/_storyadminSetup.js` converted from a classic embed panel to Components V2
  (`ContainerBuilder`), matching the pattern already used by `story/_metadataModals.js`'s
  `buildStoryPanel()`. `handleSetupSave` and `handleSetupCancel`'s terminal states now post a
  follow-up message rather than overwriting the panel with plain content, since V2's flag can
  never be removed once a message carries it.
- Turn thread welcome message (`story/_turn.js`'s `postWelcomeMessage()`) converted from plain
  `content` to an embed — plain content parses `@everyone`/role/user mentions live, and this was
  the one place admin-adjacent freeform text could reach a message a writer can't opt out of
  seeing. Prerequisite for Ground Rules' welcome-message wiring (not currently used there, but
  closes the risk before anything does flow through it).
- `commands/_storyadminSetup.js` split into four files (`_storyadminSetupSave.js`,
  `_storyadminSetupFieldModals.js`, `_storyadminSetupGroundRules.js`, plus the original) and
  `story/manage.js`'s save handler extracted to `story/_manageSave.js` — both were pushed over
  the 500-line CLAUDE.md standard by the work above. `story/manage.js` remains over budget
  (755 lines, was 690) — the fuller settings/turns/save split `docs/TODO.md`'s file-size entry
  already describes is still open.

### Added — internal only, absorbed from Unreleased
- `guild_event` table (`db/migrations/023_guild_event.sql`) and `logGuildEvent()` helper
  (`utilities.js`) — funnel instrumentation for the install-through-activation path, per
  `docs/plans/PLAN-sequencing-and-priorities.md` Stage 1 and finding 7 of
  `docs/audits/Onboarding_Review_2026-09.md`. There was previously no way to measure where
  servers drop off between adding the bot and reaching an active multi-writer story. Records
  `guild_joined`, `guild_left`, `setup_opened`, `setup_saved`, `story_created`, `writer_joined`
  (standalone join path only, not the creator's own auto-join), and `turn_finalized` — six
  non-fatal insert calls at points that already existed in code. Deliberately no `user_id`
  column: every funnel question is a per-guild count over time, and it keeps this table outside
  the privacy policy's enumerated data categories. See
  `docs/plans/completed/PLAN-guild-event-funnel.md`.

### Fixed
- `handleSetupGroundRulesModal`'s validation-failure branch called `interaction.showModal(...)`
  directly on a modal-submit interaction, which has no such method
  (`docs/reference/discordjs_reference.md` — "A modal-submit interaction cannot show a modal";
  an earlier version of that doc claimed the opposite, also corrected). Submitting the Ground
  Rules modal with invalid text (more than 10 rules, a label over 40 characters, or a
  description over 100) would throw `TypeError: interaction.showModal is not a function`.
  Fixed by replying ephemerally with the error and a new "Try Again" button
  (`btnGroundRulesTryAgain`); that button click is a `MessageComponentInteraction`, which does
  support `showModal()`, and re-opens the form pre-filled with the rejected submission. New
  `handleSetupGroundRulesRetry` handler in `commands/_storyadminSetupGroundRules.js`.
- "Invalid Webhook Token" on setup-panel toggle/tab buttons and field modals after ~15 minutes
  of an open `/storyadmin setup` session (LeeAnn, live testing). Root cause: every one of these
  handlers edited the panel via `state.originalInteraction.editReply(...)` — the *original*
  `/storyadmin setup` command's own webhook token, which expires 15 minutes after that command
  ran, no matter how fresh the triggering button/modal-submit's own token was. Replaced with
  `interaction.update(...)` (buttons) or `interaction.deferUpdate()` + `interaction.editReply(...)`
  (modal submits, which Discord lets acknowledge/edit the originating message directly since
  every modal here opens from a button click) — both use the current interaction's own token.
  10 call sites across `commands/_storyadminSetup.js`, `_storyadminSetupFieldModals.js`, and
  `_storyadminSetupGroundRules.js`.
- **Live production crash**: `/story manage` threw `DiscordAPIError[50035]` /
  `COMPONENT_CUSTOM_ID_DUPLICATED` on every open (shantismurf, live). Root cause:
  `buildPanelTabRow()`'s Story Info/Settings/Metadata tab row is rendered twice per panel (top
  and bottom, LeeAnn 2026-09-24), and both calls used identical customIds (`story_manage_tab_*`/
  `story_add_tab_*`) — Discord rejects a duplicate custom_id anywhere in a message's component
  tree, not just within one row. `buildPanelTabRow()` now takes a `position` ('top'/'bottom')
  folded into each customId; the two tab-click dispatch sites (`story/manage.js`,
  `story/add.js`) match with `customId.startsWith(...)` instead of an exact string so either
  position still routes. While in that code: also replaced its
  `state.originalInteraction.editReply(...)` with `interaction.update(...)`, the same stale-token
  bug just fixed on the setup panel (see above) — this dispatch had the identical pattern.
- Same `COMPONENT_CUSTOM_ID_DUPLICATED` bug, missed in the fix above: `commands/_storyadminSetup.js`
  has the identical "tab row repeated top and bottom" pattern for its own Server/Story tab toggle
  (`buildTabRow()`, called once at the top of the panel and again at the bottom with the same
  hardcoded `storyadmin_setup_tab_tier1`/`tier2` customIds) — would throw the same crash for any
  Manage Server holder opening the interactive setup panel. Same fix: `buildTabRow(position)` now
  folds `'top'`/`'bottom'` into each customId; `handleSetupButton`'s dispatch matches via
  `id.startsWith(...)`. Verified with a runtime smoke test against the real `buildSetupPanel`
  export (no duplicate customIds in either tab's rendered tree) and a repo-wide grep confirming no
  other "same row built twice on one message" pattern exists outside these three.

### Changed
- Setup panel channel-field copy, LeeAnn 2026-09-24: `txtSetupModalTitleMedia` ("Media/Image
  Channel" → "Story Media Channel"), `txtSetupModalTitleRestrictedFeed` ("Restricted Feed
  Channel" → "Restricted Story Feed Channel"), `txtSetupModalTitleRestrictedMedia` ("Restricted
  Media Channel" → "Restricted Story Media Channel") for consistency with the "Story Admin"
  naming convention. Per-field bot-permission wording on `txtSetupEmbedDescMedia`/
  `txtSetupEmbedDescRestrictedMedia` replaced with one shared `txtSetupChannelsPermissionNote`
  header above all four channel fields. `txtSetupEmbedDescRestrictedMedia` now also states its
  fallback (unset → Story Media Channel), matching what `resolveMediaChannelId()` already does.
- `txtSetupChannelsPermissionNote` dropped its `-# ` subtext markdown in favor of plain text
  (LeeAnn: the subtext styling plus the blank-line gap before the first field read as excess
  whitespace); also now joined to the first channel field with a single line break instead of
  the double-line gap used between field blocks, since it's a header for the group, not its own
  field.


## 3.5.6 — 2026-09-24

Provenance: git-derived.

### Added
- Join button on the story feed creation announcement. A new story was announced to the feed as
  a plain line of text with no way to act on it — the only Join button lived on the pinned
  status embed *inside* the story thread, so a member had to already be in the thread to find
  the control that gets them into the thread. Reuses the existing `btnJoinStory` label and the
  existing `story_join_<storyId>` customId, so no new config key and no new routing.
- `isStoryJoinable()` in `story/_metadata.js` — the "is this story open for new writers"
  predicate, extracted from `story/_storyStatus.js` and now shared with the creation
  announcement so the two cannot drift. A third caller is planned in the roundup's open-stories
  section (`docs/plans/PLAN-roundup-open-stories.md`).
- `test/_metadataJoinable.test.js` — seven tests on that predicate.

### Notes
- The feed button persists after the story's state changes. That is deliberate rather than
  overlooked: `validateJoinEligibility` (`story/join.js:22`) re-checks closed, joins-off,
  at-capacity and already-joined at click time, each with its own config string.


## 3.5.5 — 2026-09-22

Provenance: git-derived.

### Added
- `getSetupRequiredMessage()` in `utilities.js` — one helper owning the "this server isn't set
  up yet" decision: configured check, Manage Server split, guild-1 read, `[hubInviteUrl]`
  substitution. Returns the string or null.
- The setup-required message now also appears on `/story help`, `/mystory help`,
  `/storyadmin help` and the `/storyadmin setup` panel. Those four are exempt from the command
  gate, so an admin who went straight to setup or help previously never saw the welcome at all.
- `test/commandContexts.test.js` — asserts the serialized command payload stays guild-only.

### Changed
- Slash commands are guild-only (`setContexts(InteractionContextType.Guild)` on `/story`,
  `/mystory`, `/storyadmin`). They were being offered in DMs with the bot, where every one of
  them dead-ended on the guild guard.
- `txtSetupRequiredAdmin` rewritten as a welcome with one requirement and a prerequisites list,
  `txtSetupRequiredUser` now states what the bot is rather than reading as an error the member
  caused, and `txtStoryAddIntro` says only a title is required.
- Setup panel rebuilt from embed fields into a single embed description, so the field list and
  the unsaved-changes warning render as one body (`commands/_storyadminSetup.js`). Committed
  2026-09-20 across four commits messaged only `Update _storyadminSetup.js`. **Recorded here
  2026-09-25** — it had been left behind in a stale Unreleased section below this entry.

### Docs only, no version impact
- New-admin onboarding review (`audits/Onboarding_Review_2026-09.md`), marketing and listing
  plan, roadmap sequencing plan, and this changelog directory. 2026-09-22.
- Corrected `reference/ux_roadmap.md`, which documented three `/storyadmin` subcommands that no
  longer exist and had caused a false backlog item. 2026-09-22.

### Removed
- The unconfigured-guild check in `commands/story.js`. **Why:** unreachable — the gate in
  `index.js` catches every `/story` subcommand except `help`, and this check exempted `help`
  too — and it read `txtNotConfigured`, which migration 010 deletes as unused.
- The "Story Writer role" bullet from `txtSetupRequiredAdmin`. **Why:** it advertised a
  `/storyadmin setup` field that does not exist. The field is shelved with the community
  invitation work in `docs/plans/PLAN-first-run-experience.md`.

### Fixed
- The setup-required reply never called `replaceTemplateVariables`, so the new `[hubInviteUrl]`
  token would have rendered literally.


## 3.5.4 — 2026-09-19

### Fixed
- Turn advancement and the weekly roundup force-refetch the guild rather than trusting a cached
  copy, so a bot removal masked by a stale cache no longer silently breaks them.
- Onboarding jobs force-refetch guild and owner for the same reason.

## 3.5.3 — 2026-09-02

### Changed
- Add Panel: help text, emoji consistency, and the tab-toggle label (#62).

## 3.5.2 — 2026-09-02

### Fixed
- Double-bolded and double-colon field labels (#61).

### Infrastructure
- Database migrated to a self-hosted encrypted Hetzner instance. Documented, not a code change.

## 3.5.1 — 2026-08-26

### Added
- Mentions in story entries resolve to plain display text at write time — never a functional
  link or a raw ID, anywhere they are shown. Covers Discord's channel-obfuscation change, which
  becomes HTTP-effective 2026-11-16. Plan:
  [`plans/completed/PLAN-mention-display-text.md`](../plans/completed/PLAN-mention-display-text.md).

## 3.5.0 — 2026-08-26

The Add/Manage panel rework: Parts 1, 1b, 1c and 3 of
[`plans/PLAN-panel-rework-and-ground-rules.md`](../plans/PLAN-panel-rework-and-ground-rules.md).
Part 2 (Ground Rules) remains unbuilt.

### Added
- Story add and manage panels rebuilt as Components V2, with a Settings/Metadata tab split.
- Unsaved-changes indicator on `/story manage` (Part 1c), shown only when a staged field differs
  from what was loaded.
- Manage Users moved onto the manage panel (Part 1b).
- Warnings converted to a real Checkbox Group (Part 3), dropping the `__dismiss__` hack.

### Changed
- Pause/Resume and Close/Open Joins act immediately on `/story manage`, matching Close/Reopen,
  rather than staging behind Save.
- Pen Name staged alongside Notifications and Turn Privacy on the Manage User panel.
- Section headings restructured; Story Actions renamed to Story Management; Metadata page
  retitled Story Metadata and Tags.
- Setup panel: dirty-state warning, plainer permissions copy, added gap logging.

### Fixed
- `trimTrailingEmoji` was eating the last letter of any label not ending in an emoji
  (`Story Mode` → `Story Mod`).
- Close Story on the manage panel: a plain reply onto a Components V2 message, confirmed broken.
- Manage Users button threw a ReferenceError — `cfg` was never declared.
- Manage Users gate corrected to creator-or-admin, not admin-only.
- False unsaved-changes warning after reopening a story.
- Delay Start display on the manage panel.

## 3.4.0 — 2026-08-13

### Changed
- The bot retries database connectivity at boot instead of crash-looping (#45).

## 3.3.2 — 2026-08-13

### Added
- Manage Entries rebuilt on the Story Edit engine, with an author entry picker. Plan:
  [`plans/completed/PLAN-manage-entries-consolidation.md`](../plans/completed/PLAN-manage-entries-consolidation.md).

### Changed
- `job-runner` throttles repeated poll-failure logging to the hub channel (#44).
- Turn number is now optional on `/story edit`; help text synced.

### Fixed
- Broken template literal in the roundup; roundup embed wired to config (#41).
- Further changes to `export.js`, `roundup.js` and `config_story.sql` committed without
  descriptive messages — see the commits themselves.

## 3.3.1 — 2026-08-06

### Added
- Entry word count in the `/story read` footer (#40).

### Changed
- The entry-processing message is sent before finalize work rather than after.
- Docs reorganised by lifecycle stage; inline plans extracted to `plans/` with status headers.

## 3.3.0 — 2026-07-24

### Added
- Privacy policy posted and maintained automatically on the Hub; image-export resizing
  disclosed in it.
- Broadcast gated into `deploy.js`, so a send is armed by editing `broadcast.js` and restarting.

### Changed
- Story export images embedded as base64 rather than linked to expiring Discord CDN URLs.
- `package-lock.json` untracked, to fix recurring deploy hangups on the host.

## 3.2.2 — 2026-07-23

### Added
- Page-jump select on the edit embed.

### Changed
- Versioning policy reframed around user impact rather than strict SemVer (`CLAUDE.md`).
- Preserved draft threads renamed to "Pending Deletion" to avoid title collisions.

### Fixed
- `deleteThreadAndAnnouncement` ReferenceError in `job-runner.js` (#34).
- Summary line breaks in export.
- New turn threads use `replaceTemplateVariables` instead of an inline `.replace()`.
- Read embed refreshed via the modal-submit interaction rather than `showModal`'s caller.

## 3.2.1 — 2026-07-22

### Changed
- Version corrected to 3.2.1 and the SemVer policy codified in `CLAUDE.md`.

---

# Before v3.2.1 — reconstructed from the Hub posts

Summarised from `public/`. **Not comprehensive** — these posts were edited for readability and
to fit one Discord message. Follow each link for the full announcement as sent.

## v2.6.0 → v3.1.2 — June–July 2026
[Full post](public/2026-07-15-v2.6.0-v3.1.2.md) · posted 2026-07-15

v3.0.0 was the interface overhaul — the MAJOR bump `CLAUDE.md` cites as its worked example.

### Added
- Scene break divider (`[[break]]`), and inline translation tooltips (`[[text|translation]]`)
  in the HTML export.
- Two export options: no breaks, or breaks with turns and names.
- Turn threads link back to the main story thread.
- Writers who leave or are banned are auto-removed from that server's stories.
- Paused and departed writers grouped under an "Inactive" heading on the status post.

### Changed
- **Interface overhaul (v3.0):** add/manage panels streamlined to consistent field names and a
  single Save/Create button, replacing a multi-step flow.
- Feed channel and role setup use Discord's native select menus instead of typed text.
- `/story list` and related views sort by last activity.
- Export HTML styling refined, with a CSS block for AO3 Work Skins.

### Fixed
A stability pass after v3.0 plus eight named bug fixes — crashes on slow-mode status refresh,
archived threads, multi-page edits and closing from a turn thread; mature-rated content leaking
into public threads; draft preservation deleting drafts it should have kept; a Quick mode bug
that could permanently block a writer; a tagging race. See the post for the full list.

## v2.5 → v2.6.1 — late May 2026
[Full post](public/2026-05-29-v2.5-v2.6.1.md) · posted 2026-05-29

### Removed
- **`/storyadmin manage` — renamed to `/storyadmin user`**, because it now only changes
  user-related information. **All story administration moved to `/story manage`.**

  This is the consolidation that left `reference/ux_roadmap.md` documenting
  `/storyadmin skip`, `close` and `pause` for months after they were gone, and produced a false
  backlog item in the 2026-08-21 entry-point audit. It predates git history, so nothing in the
  repository recorded it until now. **This entry is the reason this file exists.**
- AO3 references removed from all user-facing text except the export instructions.

### Changed
- Round-robin fairness: the number of recent writers excluded from selection now scales with
  group size (none at 1–2 writers, rising to 4 at 10+).
- Turn notifications announce the story mode and carry relative timestamps.
- `/story help` restructured as a select-menu table of contents, expanded to 7 pages.
- Setup save warning moved into the header and footer.
- `/mystory list` overhauled with turn status indicators.

### Added
- Draft preservation: 24 hours to retrieve text from a turn that ended unfinalized, with a
  confirm on skip.
- Help content syncs to the Hub FAQ forum and re-syncs whenever help text changes.

### Fixed
- CreateStory column mismatch that blocked new story creation entirely.
- Roundup posting more than once.

## v2.1 → v2.5 — May 2026
[Full post](public/2026-05-10-v2.1-v2.5.md) · posted 2026-05-10

### Added
- Collaborative tagging with reaction voting on the story thread, and an approve/reject queue
  on `/story manage`.
- Slow Mode — threaded turns with no timeout, only a configurable repeating reminder.
- Story reopening from `/story manage`.
- Draft preservation (first version).

### Changed
- All story settings consolidated onto the single `/story manage` panel; user management split
  out to `/storyadmin user`.
- Help system refactored into a select-menu table of contents, mirrored to the Hub forum.

## v2.0 — April 2026
[Full post](public/2026-04-30-v2.0.md) · posted 2026-04-30

### Added
- Full story metadata: Rating, Warnings, Dynamic, Main Pairing, Other Pairings, Characters, Tags.
- Collaborative tagging (first version).
- Restricted feed channel for mature and explicit ratings.
- Weekly roundup with stats, contributor list and writer badges.
- Autocomplete on story commands taking a story ID, turn number or username.
- Reassign — returns the turn to the previous writer and requeues the skipped one.
- `/story timeleft` with a Request More Time button.
- Repost After Editing.

### Changed
- Management control panels introduced: `/mystory manage` and `/storyadmin manage`.
- Story images render as an embed grid in `/story read`.
- Entries over 4,000 characters post as multiple messages, paging correctly throughout.

---

## Before v2.0

No record exists. Git history begins 2026-07-16 and the earliest Hub post is 2026-04-30.
