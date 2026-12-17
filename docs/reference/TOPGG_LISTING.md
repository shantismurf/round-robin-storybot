# top.gg listing

Status: Reference · Created: 2026-12-17 · Last Updated: 2026-12-17

Everything needed to edit the bot's top.gg listing. Update this file whenever the listing changes.

## Links

- **Public install link** (use this in all public copy, never a raw OAuth invite):
  https://top.gg/px/projects/824502547615854592/invite
- The listing points at the current Discord application, 1575977902590267527 (since 2026-11-27).
  Invite scopes and permissions: see [HOSTING.md](HOSTING.md#bot-invitelink).
- Public privacy policy (Tumblr):
  https://www.tumblr.com/roundrobinstorybot/835011855795863552/round-robin-storybot-privacy-policy-terms-of

## Listing text

- **Short description** (under 140 characters):
  Run collaborative story writing events: everyone takes a turn adding to the tale, and the bot keeps track of everything else. (No AI)
- **Long description:** the bot's pinned intro post on the Tumblr blog, with the Tumblr-only lines cut.
  Not copied here yet.

## Slash commands

top.gg shows only each command's name and description, so subcommands are listed in the description
(100 characters max). `/storyadmin faqsync` is left off on purpose (slated for removal, see TODO.md).
The right-click "Save as plot bunny" command isn't a slash command, so it isn't listed.
Paste this whole array; top.gg replaces what's there.

```json
[
  {"name": "bunny", "description": "Browse and save plot bunnies for future stories"},
  {"name": "mystory", "description": "Your personal story dashboard: list, catchup, manage, help"},
  {"name": "prompt", "description": "Get a random writing prompt. Pick a type: Short, Long, Dialog, FFF"},
  {"name": "story", "description": "Manage stories: add, list, write, join, read, close, manage, timeleft, help, ping, tag, edit"},
  {"name": "storyadmin", "description": "Admin tools for story management: user, delete, sweep, setup, help"}
]
```

When a command or subcommand is added or removed, update this array and re-paste it on top.gg.
