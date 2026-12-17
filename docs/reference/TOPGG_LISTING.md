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
- **Long description** (Markdown, as on the listing 2026-12-17; based on the pinned Tumblr intro post):

````markdown
##  👋 Hi! This is Round Robin StoryBot, and it writes stories with your friends.
- Well, technically your friends write the stories. The bot just holds the pen, passes it around the table, and nags gently when someone's been sitting on it for three days. (You know who you are.) This bot doesn't generate any content. That's on you.
- It's a Discord bot for round robin story writing, and it's crazy fun. One writer posts their turn, the pen passes to the next, and by the end you've got a story none of you could have written alone, likely with at least one plot twist no one saw coming.

### If you live on AO3, you'll feel at home here.
- Every story gets a summary, rating, warnings, relationships, characters and freeform tags. Writers can suggest tags for a story and the story creator or a server admin approves them. Mature and Explicit stories can be kept to their own age-restricted channel, if you have a mixed server. Story chapters and series are planned for future development.

### Your Turn, Your Room
- For most stories when the pen comes to you, you'll get your own thread to draft your entry. Write as many posts as you need, edit, add a picture, start over, panic, recover—it's all good. Only the finished entry that you approve goes into the story.

### No Blank Page Syndrome
- Don't worry, the system starts with a story already on the table. Install the bot and run /storyadmin setup, and a hooded stranger in a rainy tavern will explain how everything works, then slide the quill across to you and vanish. Very dramatic. Then, the turn is yours. Continue the tale, or delete it and start your own. You have the power, Chosen One.

*(The collaborative turn-based system is really great for authors with ADHD and/or writer's block, too!)*

### Editing and Posting in Two Snaps
- If you hate typos like we hate typos, you appreciate a good editing system. Round Robin StoryBot has several different ways to edit a finalized entry, including a one-entry or full-story export file so you can edit to your heart's delight and upload it all at once. When a story is done, you can export the whole thing as a tidy HTML file to keep, share, or post straight to AO3, with all the author and metadata information at your fingertips. There's even a work skin stylesheet you can apply to keep things looking tidy.

## Start making stories with your server today!

---


Note: the bot is currently configured in English only, but it's structured to support multiple languages, so if you are interested in porting it to your language, just let me know!
````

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
