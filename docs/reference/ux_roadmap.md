# Round Robin StoryBot — UX Roadmap

Reference document for interaction flows, known gaps, and per-silo UX progress.
For system architecture and routing, see `system_roadmap.md`.

---

## Interaction Flow Overview

### `/story` Command Flows

```
/story add
  → StoryAddPanel embed (toggle buttons: mode, order, show names, hide threads)
  → story_add_open_titlesummary → modal: title + summary
  → story_add_open_settings → modal: turn length, reminder, delay hours, delay writers, max writers
  → story_add_open_metadata → modal: dynamic, rating, warnings (select menus)
  → story_add_open_tags → modal: main pairing, other rels, characters, tags, scene break
  → story_add_open_mysettings → modal: pen name, privacy select, notifications select
  → story_add_create → CreateStory()

/story join [story_id]
  → checked first, before closed, joins off or full: removed (txtJoinRemoved), already in (txtAlreadyJoined, with a line on resuming if paused)
  → a writer who left can rejoin: same form, pen name filled with the one they used in this story
  → JoinPanel embed
  → story_join_penname_* (pen name modal if needed)
  → story_join_confirm_* → StoryJoin()
  → story_join_cancel_*

/story write [story_id]
  → Quick mode: direct modal
  → Normal mode: turn thread created → write modal in thread
  → confirm_entry_* / discard_entry_* / finalize_entry_*
  → story_finalize_confirm_* → entry committed

/story read [story_id]
  → Paginated embed (splitAtParagraphs)
  → story_read_jump → page-select menu
  → story_read_edit_<entryId> → the edit panel in a message below the page (first page of each entry,
    for story admins and the entry's current writer). After a save the page behind it updates too
  → story_read_download_noturns / story_read_download_withturns → html export, ephemeral file
  → story_read_download_entries → plain-text entries export, the file the whole-story import reads
  → story_read_post_public_* → posts to feed
  → (the same three export buttons ride the close announcement, as
    story_export_close_noturns/withturns/entries_<storyId> — one shared row builder)

/story manage [story_id]
  → ManagePanel embed (shared embed builder, toggle buttons: mode, order, joins, show names, privacy)
  → story_manage_open_titlesummary → modal: title + summary
  → story_manage_open_settings → modal: turn length, reminder, max writers
  → story_manage_open_metadata → modal: dynamic, rating, warnings (select menus)
  → story_manage_open_tags → modal: main pairing, other rels, characters, tags, scene break
  → story_manage_toggle_latejoins → Close/Open Joins, applies immediately (not staged)
  → story_manage_toggle_pauseresume → Pause/Resume, applies immediately (not staged — changed
    2026-08-26; previously staged until save)
  → story_manage_save → writes all staged fields + barrier check (no longer touches
    story_status/allow_joins — both apply immediately from their own toggle buttons above)
  → ⚠️ Unsaved Changes indicator (Part 1c) → shown on the panel, above Save Settings, only when a
    staged field (the four modals above) differs from what was loaded from the DB — Pause/Resume,
    Close/Open Joins, Close, and Reopen never trigger it, since none of them are staged
  → story_manage_entries_open → the entry list (see /story edit below), then the edit panel
  → story_import_story_<storyId> (on the entry list) → modal with a file upload → the edited entries
    export comes back as the whole story: block order becomes the reading order, a changed writer
    name on a turn line re-credits that turn, a deleted block removes that turn. Refuses a file
    with any problem and reports every problem at once; otherwise a per-turn summary to confirm
    (story_import_story_confirm / story_import_story_cancel) before anything is written
  → story_manage_turns_open → Manage Turns panel
  → story_manage_review_tags (when pending tags > 0) → Manage Tags panel (approve/reject queue)
  → story_manage_close_open → reuses /story close confirm/cancel flow (story_close_confirm_*/story_close_cancel_*),
    applies immediately once confirmed
  → story_manage_reopen (when closed) → immediate reopen, no confirmation. With no active writers left, whoever
    reopens is added as a writer and gets the turn (3.16.5)

Tag Submission Thread Post (in story thread)
  → Delete button → ephemeral confirm embed → story_tag_delete_confirm_* → removes record + thread post
  → View Proposed Tags → handleViewProposedTags → all-tags embed with linked tag text and reaction counts
  → Manage Tags → handleTagManageButton (creator/admin auth check) → Manage Tags panel

/story read [story_id] tag buttons
  → Submit Tag (active writers) → story_submit_tag_* → modal → story_tag_submit_modal_*
  → View Proposed Tags (all) → story_tag_view_proposed_* → all-tags embed
  → Manage Tags (creator/admin) → story_manage_review_tags_read_* → Manage Tags panel

/story list
  → story_list_* (pagination, filter select menus)
    → filters: All Stories, Joinable Stories, My Stories, Active Stories, Paused Stories

/story edit [story_id] [turn]
  → turn given → the edit panel
  → turn omitted → the entry list (below), then the edit panel
  Story suggestions: story admins see every story on the server, writers the stories they are still in

Entry list (/story edit without a turn, and Manage Entries in /story manage)
  Story admins (server admin, creator, story admin role) see every entry. Current writers (active or
  paused) see their own. Former writers are told only current writers can edit.
  → story_edit_list_select_live_<storyId> → pick an entry → the edit panel, with "← Back to List"
  → story_edit_list_turn_<storyId> (Enter Turn Number) → modal → that turn's entry in the edit panel
  → story_edit_list_open_deleted_<storyId> (Deleted Entries, only when there are some to show) →
    the deleted list: all of them for a story admin, a writer's own deletions for a writer
  Only live entries are on the main list, so its turn numbers match /story read

Edit panel (Components V2): the same panel from every route, with buttons from the person's rights
to the entry (story/_editAccess.js), read again on every click and save
  → story_edit_prev / story_edit_next / story_edit_jump → page through a long entry
  → story_edit_open_modal → text box for this page → story_edit_modal_* → saved. A page saved past
    3,800 characters is split in two
  → story_edit_add_page → appends an empty page and opens it. Only on the last page
  → ⋯ menu:
    story_edit_repost → posts the current text to the story thread
    story_edit_export_file → the entry as a plain .txt, first line carrying its turn ID
    story_edit_import_file → modal with a file upload → story_edit_import_confirm → replaces the text
    story_edit_browse_history / story_edit_restore_* → history, and revert to a version. Moves,
      writer changes, deletions and restores are change rows: nothing to page through or restore
    story_edit_manage_order → modal, move this turn (story admins)
    story_edit_manage_writer → select menu, credit the turn to another writer (story admins)
    story_edit_manage_delete → confirmation in place of the panel → story_edit_delete_confirm_<entryId>
      / story_edit_delete_cancel
  → story_edit_manage_restore (on a deleted entry) → back to its old place. Writers can restore only
    what they deleted themselves
  → story_edit_next_entry_<entryId> (story admins) → the next turn's entry, keeping Back to List
  → story_edit_backlist → the entry list

/story tag [story_id]
  → Active writers only; opens tag submission modal
  → story_tag_submit_modal_<storyId> → handleTagSubmitModalSubmit
    → Posts voting message to story thread with 👍/👎 auto-reactions
    → Thread post buttons: Delete (submitter/creator/admin), View Proposed Tags (all), Manage Tags (creator/admin)

/story ping / timeleft / help
  → Ephemeral replies only; no follow-up interactions
```

### Reading order

A story's reading order is its own fact, held in `story_entry.entry_order` (migration 026), not
derived from `turn.started_at`. The turn number a reader sees — in the thread, in `/story read`,
on an export, in a picker — counts confirmed entries in that order. Reordering a story for
publication therefore does not rewrite when anything happened.

- A soft-deleted entry keeps its slot, so Restore puts it back between the turns it sat between.
  Every renumber carries deleted rows along.
- Abandoned quick-mode drafts are never in the order and keep a NULL.
- Two things write the order: Change Order on one turn (`story_edit_manage_order`), and the
  whole-story import, where the block order in the uploaded file becomes the order outright.
- Both are logged in `story_entry_edit` (migration 027) and show up as change rows in an entry's
  History, alongside content versions. So are deletions and restores (migration 033), from the panel
  or the import.

### Story feed announcements

```
Story created
  → postStoryFeedCreationAnnouncement posts to the feed channel (restricted feed for M/E)
  → carries a Join button (btnJoinStory, customId story_join_<id>) when the story is open,
    per isStoryJoinable() in story/_metadata.js — the same predicate the pinned in-thread
    status embed uses, so the two cannot disagree
  → validateJoinEligibility re-checks at click time, so the button degrades with a proper
    message if joins close or the story fills after the announcement is posted

Someone joins       → postStoryFeedJoinAnnouncement
Delayed story wakes → postStoryFeedActivationAnnouncement
Story closes        → postStoryFeedClosedAnnouncement
Quick mode turn     → txtQuickModeTurnStart, posted per turn
Normal/slow turn    → no bot feed post; the turn thread is created on the feed channel, so
                      what appears there is Discord's own thread-created system message
```

### Unconfigured-server gate

```
Any command on a server with no cfgStoryFeedChannelId
  → index.js blocks it and replies with getSetupRequiredMessage()

  /prompt is exempt too: it touches no stories, so a new server can use it before setup.

  Two exemptions, so a stuck admin always has a way forward:
    /storyadmin setup    → handleSetup prepends the same message above the panel
    any `help` subcommand → handleHelp / handleWriterHelp / handleAdminHelp prepend it
                            above the embed, and it clears as soon as the reader opens
                            a page (page changes edit that same message in place, so
                            leaving it would pin the notice above every page)

  The message splits on Manage Server: txtSetupRequiredAdmin lists the prerequisites an
  admin has to create before opening the panel, txtSetupRequiredUser just explains what
  the bot is and that an admin has to finish setup.
```

Commands are registered globally in production and are **guild-only** — all three builders set
`setContexts(InteractionContextType.Guild)`, so they are not offered in DMs with the bot, where
nothing the bot does would work. Before 3.5.5 they were offered there and dead-ended on the
guild guard. See `docs/plans/PLAN-dm-support.md`.

### `/bunny` Plot Bunny Flow (3.16.0)

```
/bunny   (anyone, after setup)  → private panel, newest first, 8 per page
  ## 🐰 Plot Bunnies + intro
  1. idea (trimmed)  [Jump to message]   -# Added by <stored name> <date>
  [Edit a bunny...]               own bunnies on this page (all of them for Story Admins)
  [Start a story from a bunny...] every bunny on this page
  [Add a Bunny] (blue)  [Prev] [Next]  -# Page x of y

Add a Bunny → modal: The idea (≤900) + Message link (optional, this server only), one of the two required
  → panel refreshes at page 1 with "Bunny saved!"
Right-click a message → Apps → Save as plot bunny → same modal, link filled in
  → the same private panel opens with "Bunny saved!"
Edit a bunny... → same modal, filled in, plus a Delete? checkbox
  ticked → confirm (Yes, Delete It / Cancel) → "That bunny has hopped away."
  not ticked → saved → "Bunny updated."
Start a story from a bunny... → the /story add panel opens with the idea and link in Summary
  → Create → the story exists and the bunny leaves the list (plot_bunny.story_id set, row kept)
  → closing the panel without creating leaves the bunny on the list
```

### `/prompt` Command Flow

```
/prompt [type: Short | Long | Dialog | FFF]   (anyone, any channel or thread, works before setup)
  → story/_prompt.js picks a visible prompt from prompt_library
      Short  = one-word prompts (ours and FFF's)
      Long   = two words or more: FFF or ours chosen 50/50 first, then a prompt from that side
      Dialog = our dialog lines
      FFF    = every Flash Fiction Friday prompt
      blank  = the whole library
    skipping the server's last 25 picks for that type (or half the pool if it is small)
  → public embed, brand red:
      ## <prompt>
      -# Prompt #382 by @author • view on the Flash Fiction Friday Blog   (FFF prompts)
      -# Prompt Type: Short                                               (our prompts)
    with one button: "Don't like this one? Try again!"
      clicked by the asker → rerolls in place, same type
      clicked by anyone else → their own new prompt, same type, in a new message
  → nothing left for that type → errProcessingRequest (ephemeral), logged to Hub #logs
```

New FFF prompts arrive through the weekly `fffPromptFetch` job (see Background Job Flows) and
stay hidden until the Hub owner approves them.

### `/storyadmin` Command Flows

```
/storyadmin setup
  → two-tier panel (docs/plans/PLAN-panel-rework-and-ground-rules.md Part 2 / docs/TODO.md):
    Manage Server holders see both tiers; a story admin (checkIsAdmin) without Manage Server
    sees only the tier-2 fields. Same command, same panel — hiding a tier is presentation only,
    every write re-checks Manage Server live.
      Tier 1 (Manage Server only): feed/media/restricted channels, admin role name
      Tier 2 (any story admin): roundup channel/day/hour, changelog toggle,
        Ground Rules (own authoring flow, writes immediately — see below),
        Ratings Filter toggle (staged behind Save Settings like changelog)
  → storyadmin_setup_* modal → guild config saved
  → Save Settings, first setup only (no cfgStoryFeedChannelId yet), after the summary is sent:
    starter story (story/_starterStory.js, docs/plans/PLAN-starter-story.md). Slow mode, no
    reminders. The Hooded Stranger's opening entry is Turn 1. Since 2026-12-17 (Unreleased) the
    story is created Delayed with only the stranger, and an invite embed with the Join button
    sits under the entry. The admin is added to the story thread but not as a writer; the
    first person to join gets Turn 2 and runs the tutorial ("that admin" below means them). Since 3.16.1 the stranger stays as a guide (docs/plans/PLAN-guided-starter-story.md):
    a pass before writing gets a nudge and the pen back; after the admin's Turn 2 the stranger
    takes Turn 3 (feed link back + Continue button, admin only; sleight of hand adds a scene
    break to their entry; Turn 3 entry about a minute later; pen grab), the admin gets Turn 4,
    then Turn 5 (feed link + Continue), after which the stranger leaves with a line inviting
    them to take up the pen or delete the story. During the tutorial the pen only moves between
    the stranger and that admin. Never repeated: a failed attempt (e.g. feed permissions) retries on the next save,
    a deleted starter story never comes back, servers set up earlier never get one.
  → storyadmin_setup_groundrules → paragraph-text modal, pre-filled with the approved defaults
    on an unconfigured guild → validate → pure addition saves immediately, anything else shows
    an Added/Removed/Renamed confirmation screen before writing cfgGroundRules

/storyadmin user [story_id] [user]
  → ManageUser panel — the same Components V2 panel /mystory manage shows, in admin mode
    (story/_writerPanel.js). Pen name, notification mode and turn privacy are sections with
    their own blue button, staged until Save; the bottom row is Pause/Restore and Remove.
    No panel-level Close as of 2026-10-04 — the panel is ephemeral, so Dismiss does that.
  → storyadmin_mu_* buttons → confirm prompt (a V2 container, not an embed)
    → storyadmin_mu_confirm_* / storyadmin_mu_cancel_*, where Cancel returns to the panel

(There are no /storyadmin skip, close or pause subcommands as of 2026-09-22. They existed
 earlier and were consolidated into /story manage; this block was left behind and was not
 updated at the time. Note that git history only reaches back to 2026-07-16, so the removal
 predates anything `git log` can show.
 Those actions now live on the /story manage panel: skip and reassign go through
 story/_manageTurnActions.js and DO show a confirm panel (story_manage_ta_confirm /
 story_manage_ta_confirmcancel); pause and resume go through story/_managePauseResume.js
 and are deliberately immediate, since resume restores the thread and grants a fresh full
 turn length. Resume announces the restarted turn in the story thread (all modes, no end time in slow,
 with the /story write instruction for quick mode). Extend posts the new deadline to the turn
 thread (story thread for quick mode), edits the welcome post's deadline and notifies the writer.
 Extend is disabled on slow mode stories. Close/reopen are documented under /story manage above.

 Story mode change on a live turn (Save Settings, story/_turnRetime.js applyModeChange):
   Normal/Quick -> Slow: deadline and timeout removed, slow reminder scheduled
   Slow -> Normal/Quick: fresh deadline = now + turn length
   Normal <-> Quick: deadline kept (admin uses Extend to move it)
   -> Quick with a turn thread: welcome post edited to txtQuickModeWelcomeSwitched, Finalize
      button removed (Pass/View Last Entry stay), thread stays open for the draft, Finalize
      refuses with txtFinalizeQuickMode, thread closes normally when /story write confirms
   Quick -> Normal/Slow: turn thread opened with the welcome post
   Every switch: txtTurnThreadModeChanged in the turn thread (story thread when there is none
   or it was just opened), txtTurnModeChanged to the writer, status post refreshed.
   Paused story: jobs wait for Resume, no deadline shown in the notices.

 Unsaved changes + Resume or Reopen on /story manage (3.15.0): the panel is replaced by
   txtManageUnsavedBeforeAction with [Save and <action>] [<action> Without Saving] [Cancel].
   Save and <action> runs Save (panel closes with its confirmation), then the action.
   Pause is not held, since it notifies nobody.)
```

### `/mystory` Command Flows

```
/mystory
  → Dashboard embed (active stories, turn status)
  → mystory_list_prev_* / mystory_list_next_* (pagination)
  → mystory_manage_* (manage panel for writer's own story)
    → mystory_manage_leave_confirm_* / leave_cancel_*
    → mystory_manage_pass_confirm_* / pass_cancel_*
    → mystory_manage_pause_confirm_* / pause_cancel_*
  → catchup_prev_* / catchup_next_* (entry catchup reader)
```

### Background Job Flows

```
checkStoryDelay job
  → fires after join-window expires
  → checks writer count condition
  → if met: activates story → postStoryFeedActivationAnnouncement → PickNextWriter → NextTurn

turnTimeout job
  → fires when turn deadline passes
  → ends turn, cancels pending jobs
  → deletes turn thread if exists
  → PickNextWriter → NextTurn
  → posts timeout activity to story thread

turnReminder job (normal/quick mode only)
  → fires once at reminder_timing% of turn length
  → checks writer notification_prefs: 'mention' or DM
  → DM attempt → fallback to channel mention on failure (logged)

turnSlowReminder job (slow mode only)
  → fires every reminder_timing hours (self-rescheduling)
  → verifies turn still active (turn_status = 1); cancels if not
  → DM (txtDMTurnReminderSlow) or mention (txtMentionTurnReminderSlow)
  → inserts new turnSlowReminder job for reminder_timing hours later
  → cancelled on turn end (finalize/skip/timeout) or story pause

fffPromptFetch job (weekly, global)
  → queues next week's run first
  → reads Flash Fiction Friday's newest Tumblr posts, paging back to the last known prompt (5 pages max) (tumblrApiKey in config.json)
  → adds each new prompt number to prompt_library, hidden
  → posts each to Hub #logs as /prompt would show it, with Approve / Reject
      Hub owner only (anyone else: txtPromptApproveNotAllowed)
      Approve → unhidden, live at once. Reject → stays hidden.
      Either way the post gets "✅ Approved by X on <date>" and loses its buttons.
  → a wrong title: Reject, then fix it in db/prompt_files/fff.json and Redeploy
```

---

## Known Flow Gaps & Issues

### Critical
*(none — metadata panel replaced with inline modals in v3.0.0)*

### Unimplemented / Deferred
- **Request More Time** (`story_request_more_time_*`): button exists but scheduling extension is not implemented. Requires job scheduler update.
- **DM Support**: Full DM-based story participation planned but not implemented. Implementation order documented in `../plans/PLAN-dm-support.md`.
- **Help pages**: the full overhaul landed in 3.7.0 — LeeAnn's content review of every rendered page, the admin page split three ways along the setup panel's permission tiers, and the restructure to twelve pages in reading order (overview, creating, options and metadata, find and join, writing your entry, reading and editing, your stories, managing, the command reference, then the three admin pages). The Overview page is prose with no headings by design, and the contents menu now carries a short welcome. `/story help` opens the menu, `/mystory help` jumps to the command reference, `/storyadmin help` to Server Admin Options. Inline navigation landed 2026-10-04: every page carries the contents menu with the current page selected, and a Prev/Next row under it, and a page change edits the one message rather than posting another — so the three commands all open onto a page you can read straight through instead of a dead end. Still open: AO3/tagging coverage — see `../TODO.md`.

### Hardcoded Text (to be resolved in per-silo audits)
- `ratingBadgeKey`, `modeText`, `orderText` — referenced in `../TODO.md` as hardcoded; not yet migrated to config keys.
- **Guild-context guard, three copies** — `commands/story.js`, `commands/mystory.js` and
  `commands/storyadmin.js` each reply with the same hardcoded "This command can only be used in a
  server." Found 2026-09-22, when the commands were still offered in DMs and every one of them
  landed here. As of 3.5.5 the commands are guild-only, so this is defensive code rather than a
  path users reach — it was kept, not deleted, because a client with the old command list cached
  can still fire a DM interaction during the propagation window. Low priority now, but still
  hardcoded: one config key serves all three.
- ~~`'Edit Next Entry →'` in `story/edit.js`~~ — **resolved 2026-10-23**, now `btnEditNextEntry`.
  It was found while fixing the button's behaviour, not by an audit: the label had been hardcoded
  since the button was added.
- Additional items to be identified in Silos 3–5.

### Deferred Tier B — Story Management (Silo 2)
- **list.js status icons** (lines 311–318): `🟢`, `⏸️`, `🏁`, `⏳` hardcoded in `getStatusIcon()`. Low priority; visible only as embed decoration.
- **read.js embed title emoji prefixes**: emoji used as status indicators. Low priority; no functional impact.

### Autocomplete
- Performance optimization deferred. Autocomplete queries are functional but not optimized for large story lists.

---

## Silo UX Progress

| Silo | Scope | UX Items | Status |
|------|-------|----------|--------|
| 1 — Gateway & Utilities | index.js, utilities.js, deploy.js, job-runner.js | Routing verified, logging added, bug fixed | ✅ Complete |
| 2 — Story Management | /story flows, config_story.sql, config_metadata.sql | Hardcoded text, logging gaps | ✅ Complete (Tier B status icons deferred) |
| 3 — Admin & Overrides | /storyadmin flows, config_storyadmin.sql | Staged vs. immediate action clarity, unwired modals | ✅ Complete |
| 4 — User Experience | /mystory flows, config_mystory.sql | Dashboard accuracy, help files | ✅ Complete (Tier B status icons deferred) |
| 5 — The Engine | storybot.js, config_turn.sql | Performance, documentation | ✅ Complete |
