-- Context: config_story
INSERT INTO config (config_key, config_value, language_code, guild_id) VALUES
('lblStoryTitle', '📖 Story Title', 'en', 1),
('lblQuickMode', 'Quick Mode?:', 'en', 1),
('lblTurnLength', '⏱️ Turn Length (hours) ⏱️', 'en', 1),
('lblTimeoutReminder', '🔔 Reminder Timing (%) 🔔', 'en', 1),
('txtTimeoutReminderDesc', 'Percentage of turn length (0 = off)', 'en', 1),
('lblTurnPrivacy', '🔏 Turn Thread Privacy 🔏', 'en', 1),
('lblNoHours', '⏱️ Delay Start by # of Hours (optional) ⏱️', 'en', 1),
('txtAddValidationDelayHours', 'Delay start not recognized. Enter hours or days using numerals, like `12`, `36 hours`, `2 days`, or `1d12h`. Leave blank for no delay.', 'en', 1),
('lblNoWriters', '👥 Delay Start until # Writers (optional) 👥', 'en', 1),
('lblMaxWriters', '♾️ Max Writers (optional) ♾️', 'en', 1),
('txtMaxWritersDesc', 'Set writer join cap', 'en', 1),
('btnJoinStory', '✋ Join This Story', 'en', 1),
('txtAlreadyJoined', 'You''ve already joined this story!{?[paused] If you want to resume your participation, use `/mystory manage`?}', 'en', 1),
('txtStoryJoinFail', 'You were not added to the story. Please contact an administrator.', 'en', 1),
('txtMoreWritersDelay', 'This story will begin when X more writer(s) join!', 'en', 1),
('txtStoryCreated', 'Story created successfully!', 'en', 1),
('txtMyStoriesTitle', '📚 Your Active Stories', 'en', 1),
('txtAllStories', 'All Stories', 'en', 1),
('txtJoinableStories', 'Joinable Stories', 'en', 1),
('txtMyStories', 'My Stories', 'en', 1),
('txtStoriesPageTitle', '📚 [filter_title] (Page [page]/[total_pages])', 'en', 1),
('txtStoriesPageDesc', 'Showing [showing] of [total] stories', 'en', 1),
('txtMemberStatusCanJoin', '🟢 Can Join', 'en', 1),
('txtMemberStatusCanNotJoin', '🔴 Cannot Join', 'en', 1),
('txtMemberStatusJoined', '✅ Joined', 'en', 1),
('txtStoryListFailed', 'Failed to load stories. Please try again.', 'en', 1),
('lblStoryStatus', 'Status:', 'en', 1),
('lblStoryTurn', 'Turn:', 'en', 1),
('lblStoryWriters', 'Writers:', 'en', 1),
('lblStoryMode', 'Mode:', 'en', 1),
('lblStoryCreator', 'Creator:', 'en', 1),
('txtModeQuick', 'Quick', 'en', 1),
('txtModeNormal', 'Normal', 'en', 1),
('txtModeSlow', '🔵 Slow', 'en', 1),
('txtTurnWaiting', 'Waiting to start', 'en', 1),
('txtTurnOverdue', '[writer_name] (overdue)', 'en', 1),
('txtTurnTimeLeft', '[writer_name] ([hours]h left)', 'en', 1),
('txtTurnUnknown', 'Unknown', 'en', 1),
('lblJoinPenName', '🪪 Pen Name (optional) 🪪', 'en', 1),
('txtJoinEmbedDesc', 'Choose your preferences below, then click **Confirm Join**. You can update these later from your story settings.', 'en', 1),
('txtJoinPenNameNotSet', 'Not set — will use your Discord display name', 'en', 1),
('btnJoinSetPenName', 'Set Pen Name', 'en', 1),
('btnJoinConfirm', '✅ Confirm Join', 'en', 1),
('txtJoinSuccess', '✅ Successfully joined "[story_title]"! You are writer #[writer_number].', 'en', 1),
('txtJoinStoryFull', '❌ This story has reached its maximum of [max_writers] writers.', 'en', 1),
('txtJoinNotAllowed', '❌ This story does not allow new writers to join after it has started.', 'en', 1),
('txtJoinStoryClosed', '❌ This story is closed and not accepting new writers.', 'en', 1),
('txtJoinRemoved', '❌ You were removed from this story and can''t rejoin it.', 'en', 1),
('txtJoinFormFailed', 'Failed to open join form. Please try again.', 'en', 1),
('txtJoinProcessFailed', 'Failed to process join request. Please try again.', 'en', 1),
('txtJoinPrivacyPlaceholder', 'Enter: public or private', 'en', 1),
('txtJoinNotificationPlaceholder', 'Enter: dm or mention', 'en', 1),
('txtJoinPenNamePlaceholder', 'Leave blank to use Discord display name', 'en', 1),
('txtCreateStoryTitle', 'Create New Story', 'en', 1),
('txtStoryAddIntro', 'Your story starts here! Only a title is required. Everything else has a sensible default and can be changed later with `/story manage` — set what you like, then click Create Story.', 'en', 1),
('txtStoryTitlePrompt', '⚠️ *Required — click below to set Story Title*', 'en', 1),
('txtTurnPrivacyPublicDesc', 'Turn threads are public.', 'en', 1),
('txtTurnPrivacyPrivateDesc', 'Turn threads are private.', 'en', 1),
('txtStoryAddSessionExpired', 'Your story creation session has expired. Please run /story add again.', 'en', 1),
('btnSetTitle', 'Set Story Title', 'en', 1),
('btnAddTitleAndSummary', 'Edit Title and Summary', 'en', 1),
('btnAddStoryInfo', 'Edit Story Info', 'en', 1),
('btnAddSettings', 'Edit Story Settings', 'en', 1),
('btnAddMetadata', 'Edit Story Metadata', 'en', 1),
('btnAddTags', 'Edit Story Tags', 'en', 1),
('btnAddMySettings', 'My Join Settings', 'en', 1),
('btnCreateStory', '✅ Create Story', 'en', 1),
('btnPanelTabStoryInfo', 'Story Info', 'en', 1),
('btnPanelTabSettings', 'Story Settings', 'en', 1),
('btnPanelTabMetadata', 'Metadata', 'en', 1),
('txtStoryManagementLabel', '# 🛠️ Story Management', 'en', 1),
('lblModeToggle', 'Story Mode', 'en', 1),
('lblPrivateToggle', 'Turns', 'en', 1),
('lblDelayStart', '🫷 Delay Start (optional) 🫸', 'en', 1),
('txtDelayHint', 'Leave blank to start immediately', 'en', 1),
('lblWriterOrder', 'Writer Order', 'en', 1),
('lblShowAuthors', '🪪 Show Names 🪪', 'en', 1),
('txtShowAuthorsOnDesc', 'Shows writer names with entries.', 'en', 1),
('txtShowAuthorsOffDesc', 'Entries are anonymous.', 'en', 1),
('txtOrderRandom', 'Random', 'en', 1),
('txtOrderRoundRobin', 'Round Robin', 'en', 1),
('txtOrderFixed', 'Fixed Order', 'en', 1),
('txtOrderRandomDesc', 'Completely random each turn.', 'en', 1),
('txtOrderRoundRobinDesc', 'Rotates randomly, with no repeats.', 'en', 1),
('txtOrderFixedDesc', 'Turns follow join order.', 'en', 1),
('lblJoinNotifications', '🔔 Notification Preference 🔔', 'en', 1),
('txtJoinNotificationsDesc', 'Mentions post in main story feed', 'en', 1),
('lblJoinPrivacy', '🔏 Turn Thread Privacy 🔏', 'en', 1),
('txtJoinPrivacyDesc', 'Override story privacy setting for your turns', 'en', 1),
('txtAddValidationTitleEmpty', 'Story title cannot be empty.', 'en', 1),
('txtAddValidationTitleRequired', 'Please set a story title before creating the story.', 'en', 1),
('txtListFilterPrompt', '🔍 **Filter stories:**', 'en', 1),
('txtStoryAddSectionBreakInfo', '## ℹ️ Story Info', 'en', 1),
('txtStoryAddSectionBreakSettings', '## ⚙️ Story Settings', 'en', 1),
('txtStoryAddSectionBreakMeta', '## 🗂️ Story Metadata', 'en', 1),
('txtStoryAddSectionBreakJoin', '## 🤝 My Join Settings', 'en', 1),
('txtStoryAddSectionBreakTags', '## 🏷️ Story Tags', 'en', 1),
-- close.js: confirmation reply after successful story close
('txtStoryCloseSuccess', '✅ Story closed.', 'en', 1),
-- join.js: pen name modal title
('lblJoinSetPenNameModalTitle', 'Set Pen Name', 'en', 1),
-- timeleft.js: embed field labels and hidden-authors placeholder
('lblTimeleftStory', 'Story', 'en', 1),
('lblTimeleftCurrentWriter', 'Current Writer', 'en', 1),
('lblTimeleftTurnEnds', 'Turn Ends', 'en', 1),
('lblTimeleftUpNext', 'Up Next', 'en', 1),
('txtTimeleftAuthorsHidden', '*(hidden)*', 'en', 1),
-- edit.js: pagination and edit UI strings
('lblEditPageSplitNotice', '📄 Entry split across pages', 'en', 1),
('txtEditPageSplitInstructions', 'Edits on this page do not affect other pages in the entry.\nUse ← Prev / Next → to navigate the full entry.', 'en', 1),
('btnEditPrev', '← Prev', 'en', 1),
('btnEditNext', 'Next →', 'en', 1),
('btnEditOpen', 'Edit', 'en', 1),
('btnEditHistory', 'History', 'en', 1),
('btnEditAddPage', '➕ Add Page', 'en', 1),
-- Moved into config from a hardcoded string literal in story/edit.js, 2026-10-23. Wording is
-- unchanged from what shipped. It was the last user-facing text in the edit panel that could not
-- be changed without a deploy.
('btnEditNextEntry', 'Edit Next Entry →', 'en', 1),
('lblEditEntryContent', 'Entry content', 'en', 1),
-- Added: an entry's pages are a modal-size artifact, not stored structure, so growing an entry
-- past its current page count used to mean saving and reopening to force a re-chunk. btnEditAddPage
-- appends an empty page and opens it, and txtEditModalPageHint says so inside the modal. The hint
-- is a LabelBuilder description rather than a placeholder because a placeholder never renders over
-- a pre-filled value, which is why the old save-and-reopen hint was invisible.
--
-- The Add Page sentence is wrapped in optional markers and its [add_label] token is supplied only
-- while the page on screen is the entry's last one, which is the only place the button now appears
-- (LeeAnn, 2026-10-22). Her wording is unchanged -- on page 3 of 5 the hint simply stops pointing
-- at a button that is not there. The label is substituted from btnEditAddPage rather than spelled
-- out, the same way txtEditImportConflict names the Save button.
('txtEditModalPageHint', 'Page [page] of [total] · [chars] of [limit] characters used.{? Save any changes, then use [add_label] for more room.?}', 'en', 1),
-- Moved into config from inline template literals in edit.js. Wording is unchanged from what
-- shipped. The {?...?} block is stripped when page/total are absent from the map (single-page entry).
('lblEditEmbedTitle', '#[story_num] [title] · Turn #[turn]{? · Page [page] of [total]?}', 'en', 1),
('txtEditEmbedFooter', '[chars] / [limit] on this page of [total_chars] in the full entry.', 'en', 1),
('lblEditModalTitle', 'Edit Entry{? — Page [page] of [total]?}', 'en', 1),
('txtEditRestoreWarningMulti', '*This version spans multiple pages. Restoring will replace your entire current entry and will alter the story''s turn count.*', 'en', 1),
('txtEditRestoreWarningSingle', '*Restoring will replace your entire current entry and will alter the story''s turn count.*', 'en', 1),
('btnEditHistNewer', '← Newer', 'en', 1),
('btnEditHistPrevPage', '← Prev Page', 'en', 1),
('btnEditRestore', 'Restore This Version', 'en', 1),
('btnEditHistNextPage', 'Next Page →', 'en', 1),
('btnEditHistOlder', 'Older →', 'en', 1),
('btnEditBackToEntry', '← Back to Entry', 'en', 1),
('txtEditRestoreConfirmMulti', 'Restore this version? This will replace your entire current entry, including content not shown on this page, and will alter the story''s turn count.', 'en', 1),
('txtEditRestoreConfirmTitle', 'Confirm Restore', 'en', 1),
('btnEditRestoreConfirm', 'Confirm Restore', 'en', 1),
-- Added: Manage Entries consolidation — author entry picker (/story edit with no turn given)
-- and the "Back to entries list" button shared by both the admin and author pickers
('btnEditBackToList', '← Back to List', 'en', 1),
-- Added: the single-entry file round trip on the edit panel (copyedit round trip step 5). Two
-- buttons, not one: the gap between exporting an entry and importing it back is hours or days,
-- and an interaction token on the export message dies in about fifteen minutes, so the import
-- has to start from the panel.
--
-- Export/Import, not Download/Upload -- LeeAnn, 2026-10-22: that is the word pair the rest of
-- the bot already uses. The buttons name the entry, not the turn, because they act on its
-- content; the numbered thing inside the copy is still a turn.
--
-- Plain labels, no emoji: she tried the export and import buttons with one each and took them
-- back off on 2026-10-22, preferring to keep them out until there is a mindful style plan. See
-- the comment above btnExportNoBreaks in config_metadata.sql.
--
-- Her wording throughout, approved 2026-10-22 -- see docs/plans/completed/PLAN-copyedit-round-trip.md.
('btnEditExportFile', 'Export for Editing', 'en', 1),
('txtEditExportFileInstructions', 'Download the text of turn [turn_number] ([word_count] words) for editing. This is the raw text of the entry, so keep any formatting markdown intact. Do not remove the first line, which contains the internal turn ID, so that the entry can be imported correctly.', 'en', 1),
('btnEditImportFile', 'Import Edited Entry', 'en', 1),
('txtEditImportModalTitle', 'Import Edited Entry', 'en', 1),
-- The modal's only text, on the file field itself. The instructions line above it was dropped
-- (LeeAnn, 2026-10-22): the export message already says to keep the first line, and
-- txtEditImportError quotes the exact line back if the wrong file turns up anyway.
('lblEditImportFile', 'Attach edited text file', 'en', 1),
-- A question, like the bot's other action confirms (Pause Writer?, Remove Writer?, Delete Turn
-- N?), rather than a repeat of the modal title above it -- LeeAnn, 2026-10-22.
('txtEditImportConfirmTitle', 'Replace this entry''s content?', 'en', 1),
('txtEditImportConfirm', 'Your edits will change turn [turn_id] from [from_words] to [to_words] words. After saving, this edit can be reverted from the turn''s History.', 'en', 1),
-- Appended to the same confirmation rather than being a second screen, so [save_label] is the
-- button already sitting under it. The label is substituted from its own config value rather
-- than spelled out here, the same way txtUnsavedChangesBody does it in story/manage.js, so
-- renaming the button cannot leave this sentence pointing at a button that no longer exists.
('txtEditImportConflict', 'The entry has been edited since this export was saved. Click **[save_label]** to continue.', 'en', 1),
('txtEditImportSuccess', '✅ Turn [turn_number] updated from your file.', 'en', 1),
('txtEditImportNoChange', 'No changes were detected or applied.', 'en', 1),
-- One message for both "that file is for another entry" and "that file has no turn line at
-- all": either way the first line is not this entry's, and the fix is the same.
('txtEditImportError', 'Turn ID Mismatch: The file does not match the current turn. The first line of the file must read `[export_header]` to match the current turn.', 'en', 1),
('txtEditImportTooLarge', '❌ That file is too long to store as one turn. The limit is about [limit] characters.', 'en', 1),
('lblEditMyEntryOption', 'Turn [turn_number] — [word_count] words — [preview]', 'en', 1),
('txtEditMyEntriesSelect', 'Edit Your Entry (Admins, use `/story manage` for more options):', 'en', 1),
('txtEditMyEntriesNone', 'You have no editable entries in this story yet.', 'en', 1),
-- Moved from config_other: story join/manage display keys
('lblKeepYourPrivate', 'Keep your turn threads private?:', 'en', 1),
('txtStoryAlreadyClosed', 'This story is already closed.', 'en', 1),
('txtStoryFeedJoinAnnouncement', '🎭 **[joiner_name]** just joined **[story_title]**! It''s currently **[current_writer]**''s turn until [turn_end_date].', 'en', 1),
('txtStoryFeedJoinAnnouncementNoTurn', '🎭 **[joiner_name]** just joined **[story_title]**!', 'en', 1),
('txtStoryFeedJoinAnnouncementSlow', '🔵 **[joiner_name]** just joined **[story_title]**! It''s currently **[current_writer]**''s turn (no turn timer).', 'en', 1),
('txtStoryFeedNowActive', '🎬 **[story_title] is now active!** [first_writer] will start the story. Turn ends [turn_end_date].', 'en', 1),
('txtStoryFeedNowActiveSlow', '🔵 **[story_title] is now active!** [first_writer] will start the story (no turn timer).', 'en', 1),
('txtStoryFeedDepartedWriterAlert', '⚠️ **[writer_name]** is no longer a member of this server, but is still an active writer in: [story_titles]. Run /storyadmin sweep to remove them from any active or paused stories that they''ve joined.', 'en', 1),
('txtPrivacyValidation', 'Keep Private must be "yes" or "no".', 'en', 1),
('txtManageStoryStatusActive', '▶️ Active', 'en', 1),
('txtManageStoryStatusPaused', '⏸️ Paused', 'en', 1),
('txtManageJoinOpen', '🔓 Open', 'en', 1),
('txtManageJoinClosed', '🔒 Closed', 'en', 1),
('lblManageSetTitleField', 'New Title', 'en', 1),
-- Silo 4: manage modal placeholders
('txtManageMaxWritersPlaceholder', 'Enter a number, or leave blank for no limit', 'en', 1),
('txtManageTagsPlaceholder', 'Comma-separated tags (e.g. fluff, AU, slow burn)', 'en', 1);