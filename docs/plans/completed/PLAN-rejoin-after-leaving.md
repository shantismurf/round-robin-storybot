# Let writers rejoin a story

**Status:** Built, 3.16.5
**Created:** 2026-12-23
**Last Updated:** 2026-12-23

Writers who left could never rejoin: `StoryJoin` refused any existing `story_writer` row, and the
refusal came only after the join form.

## Decisions (LeeAnn, 2026-12-23)

- A writer who left on their own, or was swept after leaving the server, can rejoin. Closed, full
  and joins-off stories still turn them away like anyone else.
- A writer removed by an admin or the story's creator gets the Removed status and can't rejoin
  that story. Creators count the same as admins: they are the admins of their story.
- A returning creator doesn't get the role back.
- Whoever reopens a story with no active writers is added as a writer and gets the turn. No extra
  message tells them so: the join line and turn notice are enough.
- Join checks whether you are already in the story before closed or full. A paused writer gets the
  already-joined message plus how to resume.
- No backfill: nobody had been removed yet.

## Left for later (docs/TODO.md, "Managing removed writers")

- Letting an admin bring a removed writer back.
- Letting the current creator hand the role to someone else.

What was built is in `docs/changelogs/INTERNAL.md`, 3.16.5.
