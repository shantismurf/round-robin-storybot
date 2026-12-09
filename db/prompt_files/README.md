# Prompt files

The `/prompt` library. These files are the source of truth for `prompt_library`, the way
`db/config_files/` is for config: on every deploy the prompt sync step (`sync-prompts.js`) adds
any prompt missing from the table and overwrites any that changed. Rows in the table that no file
lists (new Flash Fiction Friday prompts the weekly job added) are reported and left alone.

To fix, add or hide a prompt: edit the file and Redeploy. Nothing needs doing in Workbench.

## fff.json

Flash Fiction Friday prompts, built by LeeAnn's `fetch-fff-clean.mjs` (kept outside the repo
because it holds her Tumblr key). The script merges: entries already here, hand fixes included,
are kept as they are, and only new prompt numbers are added.

```json
{ "number": 382, "prompt_text": "This Is Normal", "author": "@imakewordsandpics", "url": "https://...", "hidden": false }
```

- `number` is FFF's prompt number, and what the sync matches on.
- `author` is printed as stored: an @handle, Anonymous, Collective Mod, or The FFF Collective.
- One word counts as a Short prompt, more is Long.
- If you rejected a new prompt in Hub #logs and the script later adds it here, set `"hidden": true`
  or the next deploy will make it live.

## storybot.json

Our own prompts, in three sections. The section sets the kind.

```json
{ "short": [{ "number": 1, "prompt_text": "dawn", "hidden": false }], "long": [...], "dialog": [...] }
```

Numbers only need to be unique within this file. By convention short uses 1 to 999, long 1001
to 1999 and dialog 2001 and up, so adding to one section never collides with another. Add a new
prompt with the next number in its section. Never reuse a number: to retire a prompt, set
`"hidden": true` (a removed entry stays in the table as it was).
