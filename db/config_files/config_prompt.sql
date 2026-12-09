-- Context: config_prompt
-- The /prompt command (commands/prompt.js, story/_prompt.js) and the weekly Flash Fiction Friday
-- fetch (story/_fffFetch.js). The prompts themselves live in prompt_library, synced from
-- db/prompt_files/*.json. Embed colour is cfgBrandColor in config_system.sql.
INSERT INTO config (config_key, config_value, language_code, guild_id) VALUES
('txtPromptFffCredit', '-# Prompt #[number] by [author] • [view on the Flash Fiction Friday Blog](<[url]>)', 'en', 1),
('txtPromptTypeLine', '-# Prompt Type: [type]', 'en', 1),
('btnPromptTryAgain', 'Don''t like this one? Try again!', 'en', 1),
('txtPromptApproveNotAllowed', 'Only the Hub owner can approve prompts.', 'en', 1);
