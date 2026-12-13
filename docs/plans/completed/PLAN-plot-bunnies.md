# Plot Bunnies Plan

**Status:** Implemented (3.16.0)
**Created:** 2026-12-12
**Last Updated:** 2026-12-13

Design doc: https://claude.ai/artifact/XiJpNZ8Ln2JzEmjKCtrv3P. Wording doc (all approved
2026-12-13): https://claude.ai/artifact/TFqyB3mR3KNXPsqmXUqN3W.

## Scope
- A plot bunny is idea text and/or a Discord message link, per server.
- Anyone adds. People edit or delete their own. Story Admins (role from `/storyadmin setup`,
  or Manage Server) edit or delete any.
- Nothing is posted to channels. `/bunny` opens a private panel on demand.
- Edit select menu opens the edit modal. Delete is a "Delete?" checkbox on that modal, then a
  confirmation on save.
- Start a story select menu opens the `/story add` panel with the bunny in the Summary. The bunny
  leaves the list only when that story is created (row kept with `story_id`).
- Right-click "Save as plot bunny" prefills the message link, then shows the panel.
- The list shows the stored name of whoever added the bunny.
- Not planned: review toggle, adoption, ratings, credit on the story (maybe someday).

## Files
- db/migrations/032_plot_bunny.sql, db/config_files/config_bunny.sql
- story/_plotBunny.js (logic, data, builders), commands/bunny.js, commands/bunnySave.js
- index.js (context menu, modal, button, select routing), story/add.js (prefill, mark used)
- test/plotBunny.test.js

## Logging
- show:true: bunny added, edited, deleted, story started from a bunny, bunny marked used,
  failures. show:false: panel opens, paging, menu selections.

## Version
3.16.0 MINOR (new command, table and context menu across several files), approved 2026-12-12.
