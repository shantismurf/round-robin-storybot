# Guided starter story ("the stranger stays")

**Status:** Shipped 3.16.1 / 3.16.2. 2026-12-17 change (Unreleased): invitation, see below
**Created:** 2026-12-09
**Last Updated:** 2026-12-17

Full plan and wording live in two Claude Docs, both approved by LeeAnn:
- Plan (mechanics): https://claude.ai/artifact/H2Gkp9Nme95UCAJivPxWBc
- Script (every line the bot posts): https://claude.ai/artifact/28qfJYwgpLoXEEnkqrs3yp

**2026-12-17 change (LeeAnn): invitation instead of auto-join.** The setup admin is no longer
added as a writer. The story is created Delayed (`delayWriters: 2`) with only the stranger. Under
the stranger's entry, a purple embed (`txtStarterStoryInvite`) carries the Join button. The first
person to join activates the story, gets Turn 2 and is "the admin" everywhere below. The stays
embed and tips post after their join line and Turn 2 line (`postStrangerStays`).

Builds on [PLAN-starter-story.md](PLAN-starter-story.md) (3.11.0), where the stranger left as soon as
the admin's Turn 2 started.

## What happens

1. **Creation.** Same opening as before (stranger's Turn 1, admin joins, Turn 2 line). The stranger
   no longer leaves. It pins itself as Next Writer (`next_writer_id`) and posts its sign-up sheet
   (`txtStarterStoryStays`) plus tips with a link to the admin's turn thread. The story's Scene Break
   Divider is `cfgStarterStoryDivider`.
2. **Admin passes Turn 2 without writing.** The stranger takes no turn. It posts a nudge in the feed channel
   (`txtStarterStoryPassFirst` the first time, `txtStarterStoryPassAgain` after) and the pen goes
   straight back to the admin, until they finalize.
3. **Admin finalizes Turn 2.** The stranger gets Turn 3: a real turn with no thread and no timer.
   The feed channel gets a link back to the story thread (`txtStarterStoryFeedLink`) and the story
   thread gets a **Continue** button. Only the admin who ran setup can press it; anyone else gets
   `txtStarterStoryContinueNotYours`.
4. **Continue on Turn 3.** Sleight of hand: the stranger appends a `[[break]]` line to the admin's
   latest entry (an ordinary edit, saved in History under the stranger's name) and posts
   `txtStarterStorySleight` and its tips. The posted thread message is not changed, so the tips
   point to `/story read`. A `starterStrangerTurn` job finishes the turn 25 seconds later (a 2-minute backup job covers a restart):
   the Turn 3 entry, the admin's Turn 4, then the pen grab (`txtStarterStoryPenGrab`, sheet with
   the stranger pinned again) and its tips (Hub link).
5. **Admin finalizes or passes Turn 4.** The stranger gets Turn 5, with the same feed link and
   Continue (no pause).
6. **Continue on Turn 5.** The Turn 5 entry posts, the stranger leaves, the next writer is picked
   the normal way, then the exit embed and the help line post.

During the tutorial the pen only moves between the stranger and the admin who ran setup.
Writers who join get no turn until the stranger leaves (LeeAnn, 2026-12-10). If the admin leaves,
the stranger leaves too and the normal pick takes over.

Action embeds are purple (`cfgStarterStoryLeavesColor`). Tips are plain `-#` text. The stranger's
entries are normal entry posts.

## Code

- `story/_starterTutorial.js` (DB only): `IS_STARTER_STORY_SQL`, `readStarterTutorial`,
  `getStarterTutorial`, `countConfirmedEntries`, `countEndedTurns`, `strangerStage`,
  `pickTutorialWriter`. Nothing new is stored: the starter story is the one in the guild's
  `cfgStarterStoryId` row, the stranger is its first writer, the admin its second, and progress is
  counted from confirmed entries.
- `story/_strangerTurn.js` (Discord): `playStrangerTurn` (NextTurn's hand-off when the writer is the
  bot), `handleStarterContinue` (button `story_starter_continue_<storyId>`), `finishStrangerTurn`,
  `handleStrangerTurnJob`, `postStrangerExit`, `starterActionEmbed`, `buildSignUpSheet`.
- `PickNextWriter` folds the starter check into its first query, so ordinary stories pay nothing.
- `checkIsCreator`, `/story close` and the status post's creator star skip the bot's id, so the
  admin is the creator while the stranger is in the story.
- `maybeCreateStarterStory` renamed `createStarterStory`.

## Known edges

- The stranger counts as an active writer while the tutorial runs, so it shows in writer lists
  and counts.
- An admin can still hand the pen to someone else with Manage Turns. After that writer, the pen
  goes back to the stranger.
- Starter stories created before 3.16.1 already had the stranger leave, so they never run the
  tutorial.

## Checklist

- **User-facing text:** all new keys in `db/config_files/config_onboarding.sql`, wording from the
  approved script. Reused `txtStoryThreadTurnStartSlow`, `lblStatusNextWriter`, `cfgHubInviteUrl`.
- **Logging:** stranger turn start, Continue presses (and by whom), the sleight edit, the finished
  turn and the stranger leaving are `show: true`. Wrong-person Continue is `show: true`. Missing
  config logs an error.
- **Data:** no migration. New job type `starterStrangerTurn`.
- **Tests:** `test/starterTutorial.test.js`.
- **Version:** 3.16.1 PATCH (LeeAnn, 2026-12-09: "doesn't need a full bump"), pending her OK.
- **File sizes:** `story/_strangerTurn.js` ~390 lines, one job.
