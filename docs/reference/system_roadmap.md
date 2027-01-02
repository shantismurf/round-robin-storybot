# Round Robin StoryBot — System Roadmap

Reference document for architecture, routing, and job infrastructure.
For config string keys, see `config_roadmap.md`.

---

## File Inventory

| File | Purpose | Lines |
|------|---------|-------|
| `index.js` | Entry point, Discord client, interaction router. Waits for DB reachability (`waitForDatabase()`) before running `deploy.js`, so a DB outage at boot retries with throttled logging instead of crash-looping | ~305 |
| `utilities.js` | Shared helpers: DB, logging, config, validators, parseDuration (accepts bare hours, d/h/m, spelled-out units, and formatDuration's own "96 hours (4 days)" output), formatDuration, `replyValidationError()` (ephemeral validation reply that deletes itself after `cfgValidationErrorDismissSeconds`), `replyActionFailed()` (shows a handler's error message as a reply, or as an ephemeral follow-up once the interaction is already acknowledged), `createFailureThrottle()` (burst-then-summary logging for a repeating failure/recovery cycle, e.g. DB connectivity), `getSetupRequiredMessage()`, `logGuildEvent()` (non-fatal insert into the `guild_event` funnel table) | ~770 |
| `storybot.js` | Core story engine: `CreateStory(connection, interaction, storyInput, { starter })` (returns `storyId`; `starter` seeds the starter story), `StoryJoin` (inserts a writer, or switches a former writer's row back to Active with a new `joined_at`; refuses by `joinRefusalMessage` unless `anyStatus`; returns `displayName`, plus `starterStart` when the join starts the starter tutorial), `postStoryThreadOpening` (internal: status post, creator join line, first turn line, posted in order after commit; for the starter story instead: Turn 1 line, the stranger's entry and the invite embed with a Join button), `STARTER_OPENING_KEYS`, NextTurn (hands a turn whose writer is the bot to `playStrangerTurn`), PickNextWriter (starter story tutorial branch first) | — |
| `logCapture.js` | First-minutes capture: `startFirstMinutesCapture` (started in `index.js` on `GuildCreate`), `captureLogLine` (called by `log()` for every production line). After 30 minutes the server's lines go to Hub #logs via `postFirstMinutesCapture` in `utilities.js`. In memory only, lost on restart | ~55 |
| `story/_storyDefaults.js` | `STORY_DEFAULTS`: new-story defaults shared by `/story add` and the starter story (Round Robin order since 2026-11-19) | ~25 |
| `story/_starterStory.js` | Starter story on first setup: `createStarterStory`, `claimStarterStory` (atomic claim on the `cfgStarterStoryId` marker row), `pickStarterGroundRules`, `buildStarterStoryInput`. See `docs/plans/PLAN-starter-story.md` | ~150 |
| `story/_starterOpening.js` | `seedStarterOpening`: the stranger's writer row, ended Turn 1 and confirmed entry, inside CreateStory's transaction | ~40 |
| `story/_starterTutorial.js` | Guided starter story state, DB only: `IS_STARTER_STORY_SQL` (folded into PickNextWriter's first query), `readStarterTutorial`/`getStarterTutorial` (stranger = first writer, admin = second, null once the stranger left), `countConfirmedEntries`, `countEndedTurns`, `strangerStage`, `pickTutorialWriter` (pen only goes stranger <-> admin). See `docs/plans/PLAN-guided-starter-story.md` | ~125 |
| `story/_strangerTurn.js` | Guided starter story, Discord side: `playStrangerTurn` (NextTurn hands off any turn whose writer is the bot), `handleStarterContinue` (button `story_starter_continue_<storyId>`, admin only), `finishStrangerTurn`, `handleStrangerTurnJob`, `postStrangerStays` (sign-up sheet and tips once the first joiner starts the tutorial), `postStrangerExit`, `starterActionEmbed`, `buildSignUpSheet`, `threadUrl` | ~395 |
| `story/_installWelcome.js` | `postInstallWelcome` (GuildCreate, index.js): one `txtWelcomeOnInstall` post, skipped if already set up. `pickWelcomeChannel`: System Messages Channel, else first postable text channel, else owner DM | ~60 |
| `job-runner.js` | Background job polling and execution | ~250 |
| `deploy.js` | CLI deploy, run on every bot start: migrations, config sync, command registration, hub post sync (FAQ + privacy policy + gated broadcast) | ~125 |
| `sync-prompts.js` | Prompt sync, run by `deploy.js` after config sync: `db/prompt_files/fff.json` and `storybot.json` into `prompt_library`, files win like `sync-config.js` (inserts missing, overwrites changed text/author/link/hidden/kind, reports table-only rows and leaves them alone). Matches on `source` + `source_number` (text, so FFF specials like `50(1)` and `100.3` keep their label). FFF kind from word count, ours from the file section. A failure is logged and startup carries on | `syncPrompts`, `buildPromptRows`, `diffPromptRows`, `kindFromWordCount`, `readPromptFiles` |
| `commands/prompt.js` | `/prompt` (optional `type`: Short / Long / Dialog / FFF). Guild only, allowed past the setup gate in `index.js`. Public embed with a Try again button: the asker rerolls in place, anyone else gets a fresh prompt in a new message. Also routes the Hub approval buttons (`prompt_fff_*`) | — |
| `commands/bunny.js` | `/bunny` (3.16.0): the private plot bunny panel and everything it routes — `bunny_add_<page>`, `bunny_page_<n>`, `bunny_delete_confirm_<id>_<page>`, `bunny_delete_cancel_<page>` (buttons), `bunny_edit_select_<page>` / `bunny_start_select_<page>` (selects), `bunny_add_modal_<page>`, `bunny_save_modal`, `bunny_edit_modal_<id>_<page>` (modals). Start a story calls `handleAddStory` with the bunny as `prefill`. Also exports `showSaveFromMessageModal` | ~175 |
| `commands/bunnySave.js` | The **Save as plot bunny** message context-menu item (`ContextMenuCommandBuilder`, Message type, guild only). Opens the add modal with the message link filled in | ~15 |
| `story/_plotBunny.js` | Plot bunny data and builders: `listOpenBunnies`, `getOpenBunny`, `insertBunny`, `updateBunny`, `deleteBunny`, `markBunnyUsed` (all scoped to guild and `story_id IS NULL`), `parseMessageLink` (this server's message links only, normalised to discord.com), `validateBunnyInput`, `canEditBunny` (adder or Story Admin), `bunnyPreview`, `buildBunnySummary`, `buildBunnyPanel` (8 per page, so a full page stays inside the 4,000-character V2 text limit), `buildBunnyModal` (edit adds the `Delete?` checkbox), `buildDeleteConfirm`, `BUNNY_CONFIG_KEYS` | ~270 |
| `story/_prompt.js` | `/prompt` picker and embed: `pickPrompt` (per-server, per-filter no-repeat history in memory, last 25 or half the pool), `choosePrompt`, `buildPromptMessage`, `buildPromptEmbed` (`## prompt` plus `txtPromptFffCredit` or `txtPromptTypeLine`, `cfgBrandColor`), `buildTryAgainRow` / `parseTryAgainId` | ~170 |
| `story/_fffFetch.js` | Weekly Flash Fiction Friday fetch: `runFffPromptFetch` (newest posts from the Tumblr API with `tumblrApiKey`, paging back until it reaches a prompt already in the table (5 pages of 20 at most), parsing ported from LeeAnn's `fetch-fff-clean.mjs`, new numbers (kept as text, specials included) inserted hidden, one approval post per prompt in Hub #logs), `scheduleFffPromptFetch` / `queueNextFffPromptFetch`, `handleFffApprovalButton` (Hub owner only, Approve unhides, Reject keeps hidden, post edited with `txtReviewStatus`) | ~330 |
| `sync-config.js` | Syncs SQL config files into the database; `setupOnlyKeys` excludes per-guild/system-singleton keys (e.g. `cfgPrivacyPolicyMessageId`) that are written programmatically, never by file sync | — |
| `database-setup.js` | Schema creation + numbered `db/migrations/*.sql` runner (tracked in the `migrations` table, each applied once) | — |
| `announcements.js` | Story feed announcement embeds | — |
| `faq.js` | Help page content and the Hub FAQ forum sync; the interactive readers moved to `help.js` 2026-10-04. `syncFaqPosts()` — deletes and reposts all FAQ forum threads in the hub server (deploy-time, gated on `config_help.sql` changing), posting a static thread per page with no components. Twelve pages in reading order, addressed by stable `id` via `pageById()` and never by array position; an entry with `txt` and no `lbl` renders as a lead paragraph with no heading (the Overview page is three such paragraphs); `buildPage()` is the single path every reader goes through — the three interactive commands in `help.js` and the forum sync here — and is where `[hubInviteUrl]` and `[hubSupportChannelId]` are substituted into page bodies, so any help key may carry either. `buildPage(conn, guildId, pageDef, { forFaq: true })` also prepends a page's `faqIntroKey` — only the Overview page has one, and only the forum sync passes the flag; `{ extraKeys }` appends caller-supplied label keys to that same single config query, which is how `help.js` fetches its control labels without a second round trip; `cfgFaqPostIds` stores `pageId:threadId` pairs (`parseFaqPostIds()` / `serializeFaqPostIds()`, with migration from the old positional form) | `pageById`, `stripLeadingEmoji`, `buildPage`, `buildPageEmbed`, `parseFaqPostIds`, `serializeFaqPostIds` |
| `help.js` | The in-Discord help reader: `/story help` (opens the contents menu), `/mystory help` (jumps to the command reference), `/storyadmin help` (jumps to Server Admin Options), and the controls under every page. `buildHelpControls(cfg, currentId)` returns the contents select (`story_help_toc`, with the current page marked selected so the menu doubles as a position indicator) plus a Prev/Next row (`story_help_page_<id>`, labelled `btnPrev`/`btnNext`, disabled at the first and last page); a null `currentId` yields the select alone, which is how the contents page ends up with no buttons. `buildPageView()` is the one path all three commands render a page through, so none of them is a dead end. A page change `deferUpdate`s and edits the message in place instead of posting a new ephemeral one — that is what makes the content appear to reload in the same embed, and it also clears any `getSetupRequiredMessage()` text the first view carried. Nav buttons route through `commands/story.js` whichever command opened the page, since `index.js` sends every non-`storyadmin_`/`mystory_` button there | `buildHelpControls`, `buildPageView`, `handleHelp`, `handleHelpSelect`, `handleHelpNav`, `handleWriterHelp`, `handleAdminHelp` |
| `privacy-policy.js` | Canonical `POLICY_TEXT` for the Bot's Privacy Policy & Terms of Service (mirrored in `PRIVACY_POLICY.md`); `syncPrivacyPolicy()` — edits the pinned message in the hub's `#rules` channel in place (via stored `cfgPrivacyPolicyMessageId`), or posts + pins a new one. Runs on every deploy via `deploy.js`'s hub post sync step | — |
| `broadcast.js` | `sendBroadcast()` — sends the `ANNOUNCEMENT` text to the hub announcements channel and every configured guild's story feed channel (opt-out via `cfgChangelogEnabled`), cut at each line holding only `=====` into one embed per part by `splitAnnouncement()` (title on the first, footer on the last), with `txtHubAnnouncementOptOut` as a final embed. Logs the character counts and aborts without sending if any part exceeds `EMBED_DESCRIPTION_LIMIT` or the message exceeds `EMBED_MESSAGE_TOTAL_LIMIT`. Draft announcements with `docs/tools/hub-announcement-counter.html`, since the host has no way to preview a broadcast and a send cannot be taken back. Gated by hardcoded `BROADCAST_ARMED` (must be manually flipped to `true`, then back to `false` after sending) since it's a one-shot send, not an idempotent sync; checked by `deploy.js`'s hub post sync step on every deploy | — |
| `commands/story.js` | `/story` command handler (delegates to `story/` subcommands) | — |
| `commands/storyadmin.js` | `/storyadmin` command handler | — |
| `commands/_storyadminSetup.js` | `/storyadmin setup` panel: `buildSetupPanel()` (Components V2 `ContainerBuilder`, two permission tiers — `tier1Visible` gates the Manage-Server-only field cluster), `handleSetup`, `handleSetupButton`, `handleSetupCancel`, `hasTier1Access()` (live per-action Manage Server re-check, exported for the split-out modules below) | ~470 |
| `commands/_storyadminSetupSave.js` | The setup panel's Save Settings handler — re-validates every channel, writes config, re-checks `hasTier1Access()` before writing any tier-1 field | ~270 |
| `commands/_storyadminSetupFieldModals.js` | The channels/roundup/role field-editing modals (pure rendering + state staging, no enforcement of its own) | ~210 |
| `commands/_storyadminSetupGroundRules.js` | Ground Rules server-vocabulary authoring flow — modal, validation-and-reshow, confirmation screen, writes `cfgGroundRules` directly (bypasses the panel's Save Settings staging) | ~180 |
| `commands/mystory.js` | `/mystory` command handler | — |
| `commands/_myStoryManage.js` | `/mystory manage` panel — the writer's own pen name, notifications and turn privacy (staged, committed by Save), plus Pass Turn, Pause/Resume and Leave. Components V2 as of 2026-10-01: `buildMyStoryManagePanel()` returns a `ContainerBuilder` payload, and every later edit of that message goes through `finalMessage()` | `buildMyStoryManagePanel`, `handleMyStoryManage`, `handleMyStoryManageButton`, `handlePanelPassConfirm`, `handlePanelPauseConfirm`, `handlePanelLeaveConfirm`, `handlePanelActionCancel`, `handleMyStoryManageModal` |
| `story/` | Per-subcommand modules: add, close, edit, help, join, list, manage, ping, read, timeleft, write, roundup | — |
| `story/_metadataModals.js` | Shared Components V2/modal builders for /story add and /story manage: getMetaCfg, buildStoryPanel, buildMetadataModal (Dynamic/Rating/Warnings/Ground Rules — rating options filter to NR/G/T when `state.ratingsFilter`), buildTagsModal, finalMessage | ~455 |
| `story/_groundRules.js` | Ground Rules parse/format/validate/slugify/diff logic, shared by the setup authoring flow and story-level display: `parseGroundRulesText`, `formatGroundRulesText`, `validateGroundRules`, `slugifyGroundRuleLabel`, `diffGroundRules`, `renameGroundRuleSlug`, `resolveGroundRules`, `resolveGroundRuleLabels`, `formatGroundRulesBlock`, `buildGroundRulesEmbed`. `buildGroundRulesEmbed` is the single reader-facing renderer — status post, join panel and change notice all call it | ~255 |
| `story/_manageSave.js` | `/story manage`'s Save Settings handler — writes every staged field, calls `applyModeChange()` when the mode changed, the rating-barrier thread migration, and the Ground Rules change notification | ~130 |
| `story/_turn.js` | The turn engine core: `PickNextWriter` (an admin-set Next Writer goes first, if they are still active), `NextTurn` (option `{ deferAnnouncement: true }` returns the story-thread turn-start post as `announce(connection)` for the caller to run later — `doFinalizeEntry` uses it so the line follows the entry's last page), `endTurnGuarded` (atomic guarded turn-end), `endTurnThread` (the one place a finished turn thread is disposed of, called AFTER the next turn opens: an unsaved draft is kept 24h with Delete Now; otherwise, including Finalize via `{ entrySaved: true }` and Pass > Delete via `forceDelete`, the thread is locked, archived, shows a `txtThreadScheduledDelete` countdown and is deleted after 45 seconds by an in-process timer, with a `threadDelete` job at 2 minutes as backup), `deleteThreadAndAnnouncement`, `skipActiveTurn` (admin Skip/Reassign: ends the turn only; the caller closes the thread after opening the next turn), `closeStoryInternals`, `departWriter` (shared writer-exit logic; `departedStatus` is LEFT by default, REMOVED from Manage Users), `turnEndTimeFunction`/`turnReminderOffsetMs` (the only two places a turn deadline or reminder offset is computed). Turn thread creation and the welcome post live in `_turnThread.js`, timer jobs in `_turnRetime.js`. Logs `Turn started` and the writer notice (DM or feed mention) at production level | ~725 |
| `story/_threadMessages.js` | Reads a whole turn thread in batches of 100: `fetchWriterMessages` (a writer's posts, oldest first; used by Finalize preview, confirm and save), `hasWriterMessages` (draft check, ignores bot posts, stops at the first match; used by `endTurnThread` and `handleSkipTurn`) | ~55 |
| `story/_turnThread.js` | Turn thread at start and while the turn runs: `loadActiveTurnContext` (live turn + writer + story row), `buildWelcomePost` (from the story's current mode and the turn's deadline; Quick gets `txtQuickModeWelcomeSwitched` and no Finalize button), `postWelcomeMessage` (sends it and stores `turn.welcome_message_id`), `openTurnThread` (used by `NextTurn` and by a switch out of Quick; always adds the writer, plus every active writer when the thread is public, via `turnThreadMemberIds`), `refreshWelcomePost` (edits the stored post in place, returns false when there is none to edit), `wakeThread` (unarchives a thread Discord has archived, needed before any rename, lock or unlock) | ~230 |
| `story/_turnRetime.js` | `scheduleTurnJobs` (cancels a turn's pending jobs and schedules its mode's timeout/reminder — the one place, used by `NextTurn`, Resume, Extend and a mode change), `timedReminderAt` (reminder stays the same distance before the deadline), `deadlineAfterModeChange` (only a move to or from Slow changes the deadline), `applyModeChange` (mode change on a live turn: deadline, jobs, thread opened or welcome edited, `txtTurnThreadModeChanged` + `txtTurnModeChanged`) | ~180 |
| `story/_delay.js` | `checkStoryDelay()` — evaluates a delayed story's writer-count/hour-based activation conditions; `formatDelayStatus()` — the "Delayed, starts ..." text in the status post's Status box | — |
| `story/_storyStatus.js` | `buildThreadTitle()`, `updateStoryStatusMessage()` — persistent status-embed maintenance | — |
| `story/_metadata.js` | Rating/warnings/dynamic constants and helpers: `isRestricted`, `crossesBarrier`, `ratingCodes`, `warningOptions`, `dynamicOptions`, `isStoryJoinable`, `joinRefusalMessage` (why someone with a writer row can't join, null if they left and may rejoin), feed/media channel + restricted-channel-configured resolution | — |
| `story/_migration.js` | `migrateStoryThread()` — moves a story's active thread between unrestricted/restricted channels on a rating change | — |
| `story/_managePauseResume.js` | `applyPauseActions`, `applyResumeActions`, `handleTogglePauseResume`, `handleReopenStory`, `addReopenerIfEmpty` (no active writers left: the person reopening becomes a writer and takes the turn) — pause/resume/reopen state transitions and thread retitling, each waking an archived thread first with `wakeThread`. Resume re-times the turn with `scheduleTurnJobs` from the SAVED mode and length (not the panel's staged values), refreshes the welcome post, and posts `txtTurnThreadResumed` (turn thread), `txtStoryThreadResumed` (story thread, all modes, no end time in slow) and `txtTurnResumed` (writer) | — |
| `story/_writerNotice.js` | `notifyTurnWriter()` — sends a turn notice by the writer's notification preference (DM, or feed mention), falling back to a mention when the DM fails. Used by Resume, admin Extend and a mode change. `notifyTurnClosed()` tells a writer someone else closed their turn (admin Skip/Reassign, writer pause/removal, story Close), with the kept thread's link and delete time from `endTurnThread`'s return value | — |
| `story/_manageTurnActions.js` | Admin turn actions panel: skip/reassign/extend the active turn. Extend moves the timeout and reminder (`scheduleTurnJobs`), refreshes the status post and welcome post, posts `txtTurnThreadExtended` (turn thread, or story thread for quick mode) and notifies the writer with `txtTurnExtended`. Extend is disabled on slow mode stories | ~585 |
| `story/_manageUser.js` | Admin per-writer management panel: pause/unpause/remove a writer, pen-name, notification and turn-privacy edits. Components V2 as of 2026-10-04 — the panel itself comes from `story/_writerPanel.js` in `'admin'` mode, and its three confirm prompts are `finalMessage()` containers rather than embeds, because V2 is per-message and one-way | ~395 |
| `story/_writerPanel.js` | `buildWriterPanel(state, cfg, mode)` — the one writer-settings panel behind `/mystory manage` (`'self'`) and `/storyadmin user` (`'admin'`). Only the labels, the customId prefix and the bottom action row differ between modes; the three staged settings, the Save button and the layout are built once | ~165 |
| `story/_manageEntries.js` | The entry lists' clicks: `handleManageEntriesButton` (Manage Entries in `/story manage`), `handleEntryListSelect` (pick or page), `handleEntryListButton` (Enter Turn Number, Deleted Entries, Back to List), `handleEnterTurnSubmit`. customIds all start `story_edit_list_` and end in the story id, so a list needs no session | ~95 |
| `story/_manageEntriesList.js` | Draws the entry lists (Components V2). `buildEntryListMessage(connection, interaction, { guildId, storyId, view, offset })` is the one call behind every list: it reads the person's standing and gives a story admin every entry, a current writer their own, and a former writer a refusal. `view` is `LIST_VIEW.LIVE` or `.DELETED`. The live list holds only confirmed entries, so its turn numbers match `/story read`. Also `fetchStoryEntries`, `renderEntryList`, `buildEnterTurnModal` | ~220 |
| `story/edit.js` | Opening an entry in the edit panel, answering its clicks, and saving edits: `handleEdit`, `openEditSession(connection, interaction, { guildId, storyId, turnNumber or entryId, source, fromList, read })` (the one way in, whatever was clicked), `handleEditButton`, `handleEditModalSubmit`, `handleChangeOrderModalSubmit`, `handleImportFileModalSubmit`. Every click and save goes through `checkRights` first, with the action from `actionForClick(customId)` | ~460 |
| `story/_editAccess.js` | Who may do what to an entry. `checkIsStoryAdmin` (server admin, story creator, or the story admin role: `checkIsAdmin` + `checkIsCreator`), `readStoryStanding` (story admin, current, active or former writer), `readEntryAccess` (that plus authorship, entry status and who deleted it), `EDIT_ACTION`, and `refusalFor(access, action)`, which returns the config key of the refusal or null. Current means active or paused | ~135 |
| `story/_editPanel.js` | Draws the edit panel (`buildEditPanel(state)`), its delete confirmation (`buildDeleteConfirm`) and the text box (`buildEntryModal`), and holds `EDIT_PANEL_CONFIG_KEYS`. Components V2, for the ⋯ overflow menu. What shows depends only on `state.access` and the entry's status. `pagesAfterSave` splits a page saved past 3,800 characters, because V2 caps a whole message at 4,000 | ~260 |
| `story/_editEntryActions.js` | What the panel does to an entry besides its text: `showDeleteConfirm`, `deleteEntry`, `restoreEntry`, `markRestored` (turn number and next entry after any restore), Change Order (`openChangeOrderModal`, `applyOrderChange`), Change Writer (`showWriterPicker`, `applyWriterChange`), `handleRepostEntry` | ~400 |
| `story/_importPlan.js` | Pure planning for the whole-story import, no database and no Discord: `splitStoryFile` (header and legend dropped, blocks held together across blank lines, `[[exported-at]]` read from the end) and `planStoryImport`, which decides content changes, the new reading order from the file's block order, reassignment from a changed writer name, removal by omission, restoration by inclusion, and per-entry conflicts against the export instant, plus `movedEntryIds`, which reports the turns that moved relative to the others rather than the ones a move renumbered behind it. For a file that cannot be applied at all it returns `{ problems: [{ kind, items }] }` -- every problem in the file, not the first, in one fixed order (`unknown_entry`, `duplicate_entry`, `unknown_writer`, `empty_entry`, `entry_too_large`, or `no_blocks` alone) | ~305 |
| `story/_importStory.js` | The Discord and database half of the whole-story import: `readStoryForImport` (the ordered snapshot the planner needs), `buildImportStoryButton`/`buildImportStoryModal`, `buildImportSummaryLines`/`fitSummary` (one line per changed turn, overflow attached as a file), `buildImportErrorReport` (the header line plus a bullet per problem kind, attached as a file when it outgrows a message), `handleImportStoryModalSubmit` (reads the upload, resolves mentions, plans, stages in `pendingImportData`, renders the confirm or the error report), `applyStoryImport` (one transaction: history row then content per change, the status flips, the writer repoints with its log row, then the whole order rewritten from the plan's sequence) and `handleImportStoryButton`. Plus `IMPORT_STORY_CONFIG_KEYS` | ~440 |
| `story/_editFileRoundTrip.js` | The single-turn file round trip on the edit panel: `buildSingleEntryExport` (the whole-story export's format narrowed to one entry -- delimiter, prose verbatim, `[[exported-at]]` trailer, no header or legend), `parseSingleEntryFile` (reads the trailer from the end rather than by scanning, so prose containing a similar line is not mistaken for it), `readConflictingEdit` (was this entry edited in Discord after the file was exported), `buildImportModal` (`FileUploadBuilder` inside a `LabelBuilder`), the staged confirm and the apply, plus `EDIT_FILE_CONFIG_KEYS`, which `_editPanel.js` spreads into `EDIT_PANEL_CONFIG_KEYS`. Two menu items, not one: the gap between export and import is hours or days and an interaction token lasts about fifteen minutes. `handleImportConfirm` takes `buildEditPanel` as an argument rather than importing it, since a cycle with `edit.js` would leave that key list uninitialised depending on load order | ~330 |
| `story/_editPanelReply.js` | `replacePanel(interaction, state, panel)`: after a click on a message that isn't the panel (an import confirm, the writer picker, a History restore), sends the updated panel as a new message and deletes the clicked message and the old panel. Every other panel redraw goes through the click's own `interaction.editReply()`, because the token that opened the panel dies after 15 minutes | ~60 |
| `story/_entryOrder.js` | One definition of a story's reading order (`story_entry.entry_order`, migration 026): `turnNumberSubquery`/`confirmedEntryCountSubquery`/`entryOrderSort` (the SQL fragments that replaced fifteen hand-copied numbering subqueries and five `ORDER BY t.started_at` display sorts), `nextEntryOrder`/`nextEntryOrderForEntry` (MAX + 1 over every status, called inside the confirming transaction), `readEntryPosition`, `countConfirmedEntries`, `findNextEntryId` (the confirmed entry one turn later, which is what the edit panel's Next Entry button points at), and `moveEntryToPosition` (the dense renumber behind Change Order — shifts one side of the displaced range across every status so a soft-deleted entry travels with its neighbours and Restore stays a plain status flip) | ~245 |
| `story/_entryChangeLog.js` | The non-content rows of `story_entry_edit` (migrations 027 and 033): `logEntryDelete`, `logEntryRestore`, `deletedBySubquery` (who last deleted an entry, which decides who may restore it), `logEntryReorder`, `logEntryWriterChange` (both write `content NULL` plus a `change_type`, with both sides of the change snapshotted on the row), `listStoryWritersForCredit` (every writer ever joined, any `sw_status`, capped at Discord's 25 options for the Change Writer picker and uncapped for the import, which matches names against the whole list -- a story with more than 25 writers would otherwise refuse its own unedited export) and `readEntryWriter`. Read-only history: a move or a writer change is set again with the button that set it, so the history panel disables Restore on these rows | ~145 |
| `story/_exportData.js` | `fetchStoryForExport(conn, storyId, guildId)` — the one query path behind both exports (story row, active writers, confirmed entries in turn order). Its own module so `export.js` and `_exportText.js` can share it without importing each other | ~43 |
| `story/_exportText.js` | Plain-text export of entries for copyediting: `generateEntriesTextExport`, `buildEntryDelimiter`/`parseEntryDelimiter` (kept together — the round trip rests on them agreeing), `buildCloseExportRow` + `EXPORT_ROW_CONFIG_KEYS` (shared by `close.js` and `_manageClose.js`, which each held an identical copy), `handleEntriesTextExportButton`, `buildExportStamp`/`parseExportStamp` (the machine-readable `[[exported-at ...]]` trailer, full precision, so import can ask whether an entry was edited in Discord after the file was exported). Writes `story_entry.content` verbatim — no markdown conversion, no marker substitution, no image handling — which is what makes a round trip possible without reversing a render | ~176 |
| `story/_imageUrls.js` | One definition of "this URL is an image" for the whole pipeline: `isSafeImageUrl` (https, a known image extension, no address pointing back inside the network), `extractImageUrls`, `IMAGE_LINK_RE`/`BARE_IMAGE_URL_RE`/`MARKDOWN_IMAGE_RE`/`BANG_IMAGE_RE`/`ANCHOR_IMAGE_RE`, and `DISCORD_ATTACHMENT_RE`/`isDiscordAttachmentUrl`. Replaced seven separate hard-coded `cdn.discordapp.com/attachments/` patterns across four files. Keeps two jobs apart on purpose: what counts as an image (any https image URL) versus what needs a fresh Discord signature (Discord CDN only) | ~120 |
| `story/_tagSubmit.js` | Writer-facing tag proposal flow: submit, delete own pending proposal | — |
| `story/_writeFinalize.js` | Normal/slow-mode entry finalize flow: preview, confirm, image handling, `doFinalizeEntry`. `assembleEntryContent` builds entry text from the writer's posts for both preview and confirm (each passes its own image linker). `handleFinalizeEntry` refuses with `txtFinalizeQuickMode` when the story is now Quick | — |
| `story/_writeQuickMode.js` | Quick-mode write/confirm/discard flow, including the pending-entry recovery path. `confirmEntry` closes a leftover turn thread (a turn that switched to Quick mid-turn) via `endTurnThread` | — |
| `story/_writeSkip.js` | Skip-turn flow: `handleSkipTurn`/`handleSkipConfirm` (delete-now vs 24h-preserve), `handleThreadDeleteNow`, `handleViewLastEntry` | — |
| `story/_entryRenderer.js` | Pure text/embed pagination for entries: `buildEntryPages` (each page carries the images linked in its own text, and the entry's stored word count, or a live count for a preview), `buildEntryEmbed`, `stepImagePage` (Images ◀ ▶ for every paged view), `splitAtImages`, `postThreadEntry` (splits at each image and posts it as its own message with the file re-uploaded, so thread images never go stale). The one entry footer: `ENTRY_FOOTER_KEYS`, `buildEntryFooter` (`lblEntryFooter` filled with `lblEntryFooterStory`: Entry part, then Story part). `postEntryToThread` is the only way an entry is posted to a story thread (finalize, quick submit, View Last Entry, edit repost, starter story): author line `lblEntryAuthor`, footer with the story total from `getStoryWordCount`, called after the save commits | ~300 |
| `story/_wordCount.js` | `countWords(text)`, the one word counter (AO3's rules, ported from ficfeed's `commands/wordcount.js`): runs of letters/digits/marks, each Han/Hiragana/Katakana/Thai character counts as one, apostrophes and hyphens join words, `--` is a dash. Drops image links (captions kept) and skips `[[break]]` lines. Called at save time by `_entryContent.js`, and live only for unsaved text (previews, the round-trip and import comparisons) | ~60 |
| `story/_entryContent.js` | The one place entry text is written (migration 028). `insertEntry(conn, {turnId, content, status, entryOrder?, guildName?})` and `updateEntryContent(conn, entryId, content, {editor?, previousContent?, status?, resetCreatedAt?, guildName?})` store `word_count` with the text (an `editor` also writes the history copy to `story_entry_edit`). Every save path uses them, so no other file may `INSERT INTO story_entry` or `UPDATE story_entry SET content`. Totals: `getStoryWordCount(conn, storyId)` (SUM over confirmed) and `sumStoredWords(rows)`. `backfillEntryWordCounts(conn)` fills NULL counts after login (index.js `ClientReady`), logging to Hub #logs | ~160 |
| `story/_entryMarkup.js` | Scene-break/markup helpers: `isSceneBreakLine`, `applyEntryMarkup` (render-time). `resolveMentionsToPlainText` (write-time, deliberately different — see `docs/plans/PLAN-mention-display-text.md`): flattens `@user`/`#channel`/`@role` mentions to plain display text once, at submission, never a functional link | — |
| `story/export.js` | HTML story export used by `/story read` and `/story close`: `discordMarkdownToHtml()`, `generateStoryExport()`, `handleExportPostPublic()` — embeds images as base64 (never expiring CDN links) via `_exportImages.js` | ~395 |
| `story/_exportImages.js` | Export image embedding pipeline: `collectImageUrls`, `refreshAttachmentUrls` (Discord's `/attachments/refresh-urls`), `withFreshAttachmentUrls` (swaps stored links for fresh ones for display, used by `/story read` and `postThreadEntry`), `buildImageStore` (fetch → oversize resize via Discord media proxy then wsrv.nl fallback → per-image/total byte budget), `buildImageDataBlock` (bottom-of-file base64 store + loader script) | — |
| `story/_state.js` | Shared in-memory session `Map`s (read/edit/preview/view sessions) used across the `story/` modules | — |
| `constants.js` | Named status constants for the state-machine fields: `STORY_STATUS`, `TURN_STATUS`, `JOB_STATUS`, `WRITER_STATUS`, `ENTRY_STATUS`, `STORY_MODE` — see db/init.sql + migration 015 for source of truth | ~40 |

---

## customId Routing

All Discord interactions are dispatched in `index.js` → `InteractionCreate` handler.

### Slash Commands
Routed by `interaction.commandName` to the matching command in `client.commands`.

### Slash Subcommands (`/story`)
| Subcommand | Handler | Notes |
|------------|---------|-------|
| `add` | `handleAddStory` | |
| `list` | `handleListStories` | |
| `write` | `handleWrite` | Quick mode only |
| `join` | `handleJoin` | |
| `read` | `handleRead` | |
| `close` | `handleClose` | Creator/admin |
| `manage` | `handleManage` | Creator/admin |
| `timeleft` | `handleTimeleft` | |
| `help` | `handleHelp` | |
| `ping` | `handlePing` | Creator/admin |
| `edit` | `handleEdit` | `turn` optional. Without it, the entry list for the person's rights (`_manageEntriesList.js`) |
| `tag` | `handleTagCommand` | Active writers only; opens tag submit modal |

### Modal Submissions (`isModalSubmit`)
| Prefix | Handler |
|--------|---------|
| `story_*` | `story.handleModalSubmit()` |
| `storyadmin_*` | `storyadmin.handleModalSubmit()` |
| `mystory_*` | `mystory.handleModalSubmit()` |
| `bunny_*` | `bunny.handleModalSubmit()` |

### Button Clicks (`isButton`) — tag-related
| Prefix | Handler | Auth |
|--------|---------|------|
| `story_submit_tag_<storyId>` | `handleTagSubmit` | Active writers only |
| `story_tag_submit_modal_<storyId>` | `handleTagSubmitModalSubmit` | Active writers only (modal) |
| `story_tag_delete_<submissionId>` | `handleTagDeleteButton` | Submitter / creator / admin |
| `story_tag_delete_confirm_<submissionId>` | `handleTagDeleteConfirm` | Re-checked on confirm |
| `story_tag_delete_cancel_<submissionId>` | `handleTagDeleteCancel` | Any |
| `story_tag_view_proposed_<storyId>` | `handleViewProposedTags` | All server members |
| `story_view_tags_<storyId>` | `handleViewProposedTags` | All server members (legacy alias) |
| `story_tag_manage_<storyId>` | `handleTagManageButton` | Creator/admin (auth-gated on click) |
| `story_manage_review_tags_read_<storyId>` | `handleEditTagsButton` | Creator/admin |
| `story_tag_approve_<submissionId>_<storyId>` | `handleTagReviewButton` | Creator/admin |
| `story_tag_reject_<submissionId>_<storyId>` | `handleTagReviewButton` | Creator/admin |
| `story_tag_view_prev_<storyId>_<pageIndex>` | `handleViewTagsNav` | Writers/creator/admin |
| `story_tag_view_next_<storyId>_<pageIndex>` | `handleViewTagsNav` | Writers/creator/admin |

**Manage Tags panel entry points** (`handleEditTagsButton`):
1. Read view → `story_manage_review_tags_read_<storyId>` button
2. Thread post → `story_tag_manage_<storyId>` → `handleTagManageButton` → delegates to `handleEditTagsButton`

### Button Clicks (`isButton`) — all others
| Prefix | Handler |
|--------|---------|
| `storyadmin_*` | `storyadmin.handleButtonInteraction()` |
| `catchup_*` or `mystory_*` | `mystory.handleButtonInteraction()` |
| `bunny_*` | `bunny.handleButtonInteraction()` |
| `prompt_*` | `prompt.handleButtonInteraction()`: `prompt_again_<filter>_<askerId>` (Try again), `prompt_fff_approve_<promptId>` / `prompt_fff_reject_<promptId>` (Hub approval) |
| all others | `story.handleButtonInteraction()` |

Duplicate button clicks (same user + customId already in-flight) are suppressed via `processingButtons` Set and logged at `show: false`.

### String Select Menus (`isStringSelectMenu`)
| Prefix | Handler |
|--------|---------|
| `story_*` | `story.handleSelectMenuInteraction()` |
| `bunny_*` | `bunny.handleSelectMenuInteraction()` |

### Message Context Menu (`isMessageContextMenuCommand`)
Looked up by command name and passed through the same setup gate as slash commands. The only one is **Save as plot bunny** (`commands/bunnySave.js`).

No storyadmin or mystory select menus exist as of Silo 1 audit.

---

## Job Type Registry

Jobs are stored in the `job` table and polled every 60 seconds by `job-runner.js`.

| `job_type` | Handler | Description |
|------------|---------|-------------|
| `checkStoryDelay` | `handleCheckStoryDelay()` | Fires when the join-window expires; activates story if writer count met |
| `turnTimeout` | `handleTurnTimeout()` | Fires when a turn deadline passes; ends turn, advances to next writer. Not created for slow mode turns — `scheduleTurnJobs` in `story/_turnRetime.js`. A mode change to Slow cancels it. |
| `turnReminder` | `handleTurnReminder()` | Fires once partway through a turn (at `reminder_timing`% of turn length) to remind the active writer. Normal/quick mode only. Scheduled the same distance before the deadline, so Extend moves it too (`timedReminderAt`). |
| `turnSlowReminder` | `handleSlowTurnReminder()` | Fires every `reminder_timing` hours to remind the writer of an open slow mode turn. Self-rescheduling: inserts a new job on fire. Cancelled on turn end or story pause. |
| `weeklyRoundup` | `handleWeeklyRoundup()` (story/roundup.js) | Weekly summary post. Dedup via `job_log` table — `INSERT IGNORE` on `(job_type, guild_id, window_key)` ensures only the first execution per window posts. |
| `departedWriterAudit` | `handleDepartedWriterAudit()` | Daily, global (not per-guild). Replaces the old `GuildMemberRemove`/`GuildBanAdd`-driven auto-sweep (removed along with the `GuildMembers` privileged intent) — checks guild membership once per distinct active/paused writer per guild, and if they're gone, posts one alert to the story feed channel listing every story they're still in, telling admins to run `/storyadmin sweep`. Self-rescheduling: inserts a new job 24h out on completion; `scheduleDepartedWriterAudit()` seeds the first one on startup if none is pending. |

| `fffPromptFetch` | `runFffPromptFetch()` (story/_fffFetch.js) | Weekly, global. Reads Flash Fiction Friday's newest Tumblr posts, paging back until it reaches a known prompt (5 pages of 20 at most), adds new prompt numbers to `prompt_library` hidden, and posts each to Hub #logs with Approve/Reject. Next week's job is queued before the run, and the run never throws, so a bad week can't end the cycle. `scheduleFffPromptFetch()` seeds the first one 10 minutes after startup if none is pending. |
| `starterStrangerTurn` | `handleStrangerTurnJob()` (story/_strangerTurn.js) | Guided starter story: the backup for the stranger's Turn 3 entry (an in-process 25-second timer normally posts it), 2 minutes after Continue and the sleight of hand runs. Payload `{ storyId, guildId, turnId }`, tied to the stranger's turn, so ending that turn cancels it. |

Job retry: max 3 attempts, 5-minute delay between retries. Status codes: `0`=pending, `1`=in-progress, `2`=permanently failed, `3`=cancelled, `4`=completed.

On startup, any job still at status `1` is re-queued to `0` — a job only stays claimed while its handler is synchronously running, so if the process restarted mid-job (e.g. a deploy), the row is orphaned rather than genuinely stuck. Completed/cancelled/failed jobs (`2`/`3`/`4`) older than 30 days are purged once per day.

Note: status `2` is dual-purpose — set both by the retry exhaustion path in `job-runner.js` (genuine permanent failure, `attempts` = 3) and by pause/extend actions that cancel a job before rescheduling it (`attempts` = 0). Check `attempts` to tell the two apart when auditing. Status `3` is used when a turn ends outright (skip, timeout, close, remove) via `endTurnGuarded()` — no replacement job follows.

### job_log table

Permanent record of completed scheduled job windows. Used for idempotency — a job checks `job_log` before acting, not the transient `job` table state.

| Column | Type | Purpose |
|--------|------|---------|
| `job_type` | VARCHAR(50) | Matches `job.job_type` |
| `guild_id` | BIGINT NOT NULL | Guild the job ran for |
| `window_key` | VARCHAR(100) | Unique identifier for the logical window (e.g. scheduled ISO timestamp) |
| `scheduled_at` | DATETIME | When the job was supposed to run |
| `posted_at` | DATETIME | When it actually ran (DEFAULT NOW) |

Unique constraint on `(job_type, guild_id, window_key)` — duplicate insert fails silently via `INSERT IGNORE`.

---

## Key Shared Utilities (`utilities.js`)

| Function | Purpose |
|----------|---------|
| `getConfigValue(conn, key, guildId)` | Config string lookup with guild override; logs on miss |
| `log(content, { show, guildName, hub, ping })` | Unified logger; `show: false` = test-mode only; `hub: true` also posts to Hub #logs; `ping: true` @mentions `cfgHubLogPingUserId` on that post (new installs only) |
| `validateStoryAccess(conn, storyId, guildId)` | Checks story exists, belongs to guild, is active |
| `validateActiveWriter(conn, userId, storyId)` | Checks user holds the current turn |
| `hasManageServer(interaction)` | **Server Admin**, the higher level: holds Manage Server. Single definition — `hasTier1Access()` in `commands/_storyadminSetup.js` delegates here. Administrator satisfies it (discord.js `has()` defaults `checkAdmin=true`) |
| `checkIsAdmin(conn, interaction, guildId)` | **Story Admin**, the lower level: `hasManageServer()`, or holds the role named by `cfgAdminRoleName`. Tested Administrator until 2026-10-01, which left it stricter than the setup panel's own tier-1 gate |
| `isGuildConfigured(conn, guildId)` | True once `cfgStoryFeedChannelId` holds a non-empty value |
| `getSetupRequiredMessage(conn, interaction)` | The "server isn't set up yet" copy, or null if it is. Splits on Manage Server (`txtSetupRequiredAdmin` / `txtSetupRequiredUser`), reads from guild 1, substitutes `[hubInviteUrl]`. Called by the `index.js` gate, all three `help` handlers and `handleSetup` |
| `createThread(interaction, guildId, keyValueMap)` | Creates public or private Discord thread with permissions |
| `resolveStoryId(conn, guildId, guildStoryId)` | Resolves guild-local story number to internal PK |
| `getTurnNumber(conn, storyId)` | Next confirmed turn number for display |
| `getEntryEditInfo(conn, entryId, authorId, createdAt)` | Edit metadata with 1-hour grace suppression |
| `chunkEntryContent(content, maxChunkSize)` | Splits long entries at paragraph boundaries (defaults to `EDIT_PAGE_LIMIT`) |
| `EDIT_PAGE_LIMIT` | `3800` — the edit modal's per-page budget. Exported so the UI strings that quote the number (`txtEditEmbedFooter`, `txtEditModalPageHint`) cannot drift from the value used to split |
| `restoreChunkEdges(originalText, editedText)` | Re-attaches an edit page's original leading/trailing whitespace after the modal trims it, so seam paragraph breaks survive a save |
| `replaceTemplateVariables(template, keyValueMap)` | `[key]` substitution in config string templates. `{?...?}` optional blocks drop when a `[token]` inside is unfilled; inside a block, `[[text]]` is a literal (e.g. link text) that prints as `[text]` when kept. Outside a block `[[...]]` is left as written |
| `sendUserMessage(conn, interaction, writerId, cfgKey)` | DM writer; falls back to channel mention |
| `sanitize(input, maxLength)` | Escapes HTML entities and Discord markdown for embed fields |
| `sanitizeModalInput(input, maxLength, multiline)` | Normalizes whitespace from modal text inputs |
| `splitAtParagraphs(text, maxLen)` | Splits embed text at paragraph boundaries |
| `closeOrphanedGuildStories(conn, guildId)` | Bulk-closes a guild's stories on lost bot access (Discord `10004` Unknown Guild, or `50278` no mutual guilds surfaced via a forced re-fetch): ends any active turns, closes stories, cancels pending jobs |
| `configColor(cfg, key, context)` | Parses a `#RRGGBB` colour key (`cfgBrandColor`, `cfgWarningColor`) from a fetched cfg object into the integer `setColor()` takes. Returns null and logs when missing, so callers skip `setColor()` rather than throw |
| `logGuildEvent(conn, guildId, eventType, detail?)` | Non-fatal insert into `guild_event` (funnel instrumentation — see below); never throws, always called with the plain pool connection after any enclosing transaction has committed |

---

## Funnel Instrumentation (`guild_event`)

Added for `PLAN-sequencing-and-priorities.md` Stage 1 / `Onboarding_Review_2026-09.md` finding 7,
to measure where servers drop off between install and an active multi-writer story. Schema:
`db/migrations/023_guild_event.sql` — `guild_id`, `event_type`, optional JSON `detail`,
`created_at`. Deliberately has no `user_id` column: every question this table answers is a
per-guild count over time, and `story_writer` already records per-writer identity for any
story-scoped question. Written via `logGuildEvent()` (above), never inline.

| `event_type` | Fired from |
|---|---|
| `guild_joined` | `index.js` — `Events.GuildCreate` |
| `guild_left` | `index.js` — `Events.GuildDelete` |
| `setup_opened` | `commands/_storyadminSetup.js` — `handleSetup`; `detail: { isOwner, hasManageGuild }` |
| `setup_saved` | `commands/_storyadminSetup.js` — `handleSetupSave`, after config is persisted; `detail: { isFirstSetup, isOwner }` |
| `story_created` | `storybot.js` — `CreateStory`, after its transaction commits (not for the starter story) |
| `starter_story_created` | `storybot.js` — `CreateStory` with the `starter` option, after commit. Kept separate so the starter story doesn't count as an admin making a story |
| `writer_joined` | `story/join.js` — `handleJoinConfirm`, after its transaction commits. Only fires for the standalone join flow, not the creator's own auto-join inside `CreateStory` — the funnel question is "did a second person join," which `story_created` doesn't already answer |
| `turn_finalized` | `story/_writeFinalize.js` — `doFinalizeEntry`, after its transaction commits (covers both call sites in `_writeFinalize.js`, since both route through this one function) |

---

## Logging Convention

- `log(msg, { show: true })` — Always visible; use for state changes, errors, missing config keys.
- `log(msg, { show: false })` — Visible only in test mode (`testMode: true` in config.json); use for entry points, API calls, validation outcomes.
- Format for errors: `functionName failed for [context]: ${error?.stack ?? error}`
- `deploy.js` uses raw `console.log` intentionally — it is a CLI tool run before the bot starts and is developer-only. This is the only exception to the `log()` standard.

---

## Silo Audit Status

| Silo | Files | Status |
|------|-------|--------|
| 1 — Gateway & Utilities | index.js, utilities.js, deploy.js, job-runner.js | ✅ Complete |
| 2 — Story Management | commands/story.js, story/, config_story.sql, config_metadata.sql | ⬜ Pending |
| 3 — Admin & Overrides | commands/storyadmin.js, config_storyadmin.sql | ⬜ Pending |
| 4 — User Experience | commands/mystory.js, config_mystory.sql | ⬜ Pending |
| 5 — The Engine | storybot.js, config_turn.sql | ⬜ Pending |
