-- Migration 029: prompt_library table for the /prompt command
-- Rows come from db/prompt_files/*.json through the prompt sync step in deploy.js, plus new
-- Flash Fiction Friday prompts the weekly fffPromptFetch job adds (hidden until approved in Hub #logs).
-- source is fff or storybot. source plus source_number is the key the sync matches on.
-- kind is short (one word), long (two words or more) or dialog.
CREATE TABLE IF NOT EXISTS prompt_library (
  prompt_id INT AUTO_INCREMENT PRIMARY KEY,
  source VARCHAR(20) NOT NULL,
  kind ENUM('short', 'long', 'dialog') NOT NULL,
  source_number INT NOT NULL,
  prompt_text VARCHAR(255) NOT NULL,
  author VARCHAR(100) NULL,
  source_url VARCHAR(500) NULL,
  is_hidden TINYINT NOT NULL DEFAULT 0,
  added_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_prompt_source_number (source, source_number),
  KEY idx_prompt_kind (kind, is_hidden)
)
