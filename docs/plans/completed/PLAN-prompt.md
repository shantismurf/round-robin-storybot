# Plan: /prompt, random story prompts with Flash Fiction Friday

**Status:** Implemented (3.14.0)
**Created:** 2026-12-09
**Last Updated:** 2026-12-09

Worked out with LeeAnn in the Claude Doc "Plan: /prompt, random story prompts with Flash Fiction
Friday" (2026-12-09), which holds the full discussion. This file records what was built.

## What it does

`/prompt` gives anyone a random writing prompt, publicly, in any channel or thread, before or
after setup. An optional `type` filter picks Short (one word), Long (two to eight words: FFF or
ours chosen 50/50 first), Dialog, or FFF. A server won't see the same prompt again until 25 others
of that type have come up (or half the pool, if smaller). The history is in memory per server and
type, so it resets on restart.

The embed is `## <prompt>` with a subtext line under it: FFF prompts carry
`txtPromptFffCredit` (number, author, link to the post in `<>` so no preview shows), our own carry
`txtPromptTypeLine` ("Prompt Type: Short", the kind column title-cased). Colour `cfgBrandColor`.

A **Try again** button rerolls with the same filter. The person who asked rerolls in place.
Anyone else who clicks gets their own new prompt in a new message, so nobody's prompt is
overwritten (LeeAnn, 2026-12-09).

## Data

- Migration `029_prompt_library.sql`: `prompt_library` (prompt_id, source fff/storybot, kind
  ENUM short/long/dialog, source_number, prompt_text, author, source_url, is_hidden, added_at),
  unique on source + source_number. No date or description columns (her call).
- `db/prompt_files/fff.json` (332 FFF prompts, #30 to #384, from her 2026-12-09 run with title
  fixes) and `storybot.json` (315 short words, 166 long phrases, 68 dialog lines, all her edits).
- `sync-prompts.js`, a deploy step after config sync, mirrors sync-config: files win, table-only
  rows are reported and left alone. She edits prompts in the files, never in Workbench.
- FFF #1 to #29 are lost (the old blog is gone). 22 early prompts (#36 to #98) and #152 are
  missing from the first run. `fetch-fff-gaps.mjs` (in project files) fetches the 22.

## Weekly FFF fetch

`fffPromptFetch`, a self-rescheduling job like `departedWriterAudit`, reads FFF's newest 20 posts
with `tumblrApiKey` from config.json, parsing ported from her fixed script. New numbers are added
hidden and each is posted to Hub #logs (the post is the Hub log) with Approve / Reject, usable by
the Hub owner only. Approve unhides, Reject keeps hidden, and the post is edited with
`txtReviewStatus` and loses its buttons. A wrong title gets rejected and fixed in fff.json.

## Side items in the same release

- `cfgBrandColor` #B71F1F (prompts, Ground Rules replacing `cfgGroundRulesColor`, Closed in the
  status post) and `cfgWarningColor` #FF6B6B (restore confirm, delete-entry confirm, edit-file and
  import conflicts, tag-delete confirm moved from #ED4245), read through `configColor()`.
- `btnTagApprove`/`btnTagReject` renamed `btnApprove`/`btnReject`, `txtTagStatus` renamed
  `txtReviewStatus`, so tags and prompts share them.
- `story/_editHistory.js` restore confirm: the four hard-coded English fallbacks removed, and
  `btnEditRestoreCancel` retired for `btnCancel`.
- Help: one sentence added to `txtHelpOverviewWriting` (her wording).
