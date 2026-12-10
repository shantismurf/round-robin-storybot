-- Migration 030: prompt_library.source_number becomes text
-- FFF numbered a few specials like 50(1) or 100.3, and /prompt shows the number exactly as FFF wrote it.
-- The weekly fetch casts it back to a number when it looks for the newest prompt already stored.
-- The old row 100 is relabelled 100.5 to match FFF's list, so the sync updates it instead of adding a second copy.
ALTER TABLE prompt_library MODIFY source_number VARCHAR(20) NOT NULL;
UPDATE prompt_library SET source_number = '100.5' WHERE source = 'fff' AND source_number = '100';
