-- Migration 032: plot_bunny table for the /bunny command (3.16.0).
--
-- A plot bunny is a story idea saved for later: a line of text, a link to the Discord message
-- where it came up, or both. Each server keeps its own list. See docs/plans/completed/PLAN-plot-bunnies.md.
--
-- story_id stays NULL while the bunny is on the list. Creating a story from it sets story_id,
-- which takes it off the list but keeps the row, so a story could credit its bunny one day.
-- added_by_name is the adder's display name at the time, so the list still shows a name after
-- they leave the server.
--
-- NOTE no semicolons inside these comments. The migration runner splits the file on the
-- statement separator before it strips comment text.

CREATE TABLE IF NOT EXISTS plot_bunny (
  bunny_id INT AUTO_INCREMENT PRIMARY KEY,
  guild_id BIGINT NOT NULL,
  idea_text VARCHAR(1000) NULL,
  message_url VARCHAR(255) NULL,
  added_by VARCHAR(32) NOT NULL,
  added_by_name VARCHAR(100) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by VARCHAR(32) NULL,
  updated_at DATETIME NULL,
  story_id BIGINT UNSIGNED NULL,
  KEY idx_plot_bunny_guild_open (guild_id, story_id, created_at)
)
