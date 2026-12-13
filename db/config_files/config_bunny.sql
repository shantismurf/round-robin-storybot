-- Context: config_bunny
-- The /bunny command and the Save as plot bunny right-click item (commands/bunny.js,
-- commands/bunnySave.js, story/_plotBunny.js). Bunnies live in the plot_bunny table (migration 032).
-- The command description and the right-click item name are set in the command files, like every
-- other command's. Wording approved by LeeAnn 2026-12-12.
INSERT INTO config (config_key, config_value, language_code, guild_id) VALUES
('txtBunnyPanelTitle', '## 🐰 Plot Bunnies', 'en', 1),
('txtBunnyPanelIntro', 'Story ideas saved for later. Add one, or pick one to start a story.', 'en', 1),
('txtBunnyListLine', '**[position].** [idea_text]{?\n[[Jump to message]]([message_url])?}\n-# Added by [added_by_name] [added_at]', 'en', 1),
('txtBunnyListEmpty', 'No bunnies yet! When an idea hops up in conversation, add it here, or right-click the message and pick Save as plot bunny.', 'en', 1),
('btnBunnyAdd', 'Add a Bunny', 'en', 1),
('txtBunnyEditMenuPlaceholder', 'Edit a bunny...', 'en', 1),
('txtBunnyStartMenuPlaceholder', 'Start a story from a bunny...', 'en', 1),
('txtBunnyOptionLinkOnly', 'Saved message', 'en', 1),
('txtBunnyModalAddTitle', 'Add a Plot Bunny', 'en', 1),
('txtBunnyModalEditTitle', 'Edit Plot Bunny', 'en', 1),
('lblBunnyIdea', 'The idea', 'en', 1),
('txtBunnyIdeaPlaceholder', 'What if the dragon was the one who needed rescuing?', 'en', 1),
('lblBunnyLink', 'Message link (optional)', 'en', 1),
('txtBunnyLinkPlaceholder', 'Paste a message link here', 'en', 1),
('txtBunnyAdded', '🐰 Bunny saved! It''s on the list whenever you''re ready for it.', 'en', 1),
('txtBunnyUpdated', '✅ Bunny updated.', 'en', 1),
('txtBunnyDeleteConfirm', '⚠️ Delete this bunny? This can''t be undone.\n> [idea_preview]', 'en', 1),
('txtBunnyDeleted', 'That bunny has hopped away.', 'en', 1),
('txtBunnySummaryTemplate', '[idea_text]{?\n\n[message_url]?}', 'en', 1),
('txtBunnyNeedIdeaOrLink', 'Add an idea, a message link, or both—just add something.', 'en', 1),
('txtBunnyLinkInvalid', 'That doesn''t look like a link to a message in this server. Right-click the message and pick Copy Message Link.', 'en', 1),
('txtBunnyNotFound', 'That bunny isn''t on the list anymore. It may have been deleted or turned into a story.', 'en', 1);
