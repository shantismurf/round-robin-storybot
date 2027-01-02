# Edit Panel Redesign

Status: Built 2027-01-02 (3.17.0), PR open. Needs merge, Redeploy and a live check
Created: 2027-01-02
Last Updated: 2027-01-02
Implemented: 2027-01-02

Approved by LeeAnn 2027-01-02. Drafted and edited in a Claude Doc:
https://claude.ai/artifact/UDUCdgvnNBQusKuB8vz5DG

Every way of editing an entry opens the same Components V2 panel, and the buttons on it depend only
on the person's rights to that entry.

## Who can do what

"Story admin" means a server admin, the story's creator, or anyone with the story admin role, if one
is set up. "Current writer" means active or paused in the story.

| Action | Current writer, own entry | Former writer, own entry | Story admin, any entry |
|---|---|---|---|
| Edit, Add Page, History, Repost to Story Thread | Yes | No | Yes |
| Export for Editing, Import Edited Entry | Yes | No | Yes |
| Delete Entry | Yes, after confirming | No | Yes, after confirming |
| Restore Entry | Only if they deleted it | No | Yes |
| Change Order, Change Writer, Next Entry | No | No | Yes |

- Someone who rejoins gets these rights back. Rights are read again on every click and save.
- A writer's Deleted Entries list shows only what they deleted themselves.
- On a deleted entry, Restore This Version in History also brings the entry back, so it follows
  Restore Entry's rule.
- Current writers can still edit entries in a closed story.
- Who counts as the creator is unchanged (`checkIsCreator`). Storing the creator is a TODO item.

## The panel

```
#12 Story Title · Turn #8 · Page 2 of 2
(entry text)
115 / 3800 on this page of 3915 in the full entry.

[ Page 2                                  > ]
[← Prev] [Next →]
[Edit] [➕ Add Page] [⋯]
[Next Entry →] [← Back to List]

⋯ menu
   Repost to Story Thread / Export for Editing / Import Edited Entry / History
   Change Order / Change Writer      (story admin)
   Delete Entry                      (red)
```

- History shows only when there is some, and Add Page only on the last page.
- Delete Entry swaps the panel for a confirmation, and Cancel brings it back.
- A deleted entry shows [DELETED] for its turn number. Delete Entry goes, Restore Entry appears next
  to ⋯, and Edit, Add Page, Repost, Import, Change Order and Change Writer are off until restored.
- The page-split note is gone: V2 allows 4,000 characters in a whole message and a page can hold
  3,800. A page saved past 3,800 is split in two when the panel redraws.

## Ways in

| From | What opens |
|---|---|
| `/story edit` with a turn number | The panel |
| `/story edit` without one | The entry list, then the panel |
| Manage Entries in `/story manage` | The entry list, then the panel |
| Edit in `/story read` | The panel, for one-page entries too |

After a save, the `/story read` page behind the panel updates if Edit was clicked in the last 15
minutes. After that it shows the new text the next time a page is turned.

The entry list holds only live entries, so its turn numbers match `/story read`. It has an Enter
Turn Number button, and a Deleted Entries button when there are some to show.

## Decisions (LeeAnn, 2027-01-02)

- Pausing isn't disciplinary, so paused writers keep their editing rights.
- History keeps its "Edited by" wording, writers can revert an admin's edit, and nobody is notified
  about admin edits.
- Every change counts as an edit in `/story read`: text, order, writer, delete and restore.
- No emoji on the new buttons, and the old one comes off Repost to Story Thread.

## Data

Migration 033 adds `delete` and `restore` to `story_entry_edit.change_type`. The newest delete row
says who deleted an entry. No backfill: before this only story admins could delete, so a deleted
entry with no row counts as deleted by one.

## Logging

| Event | Tier | What it logs |
|---|---|---|
| Entry deleted or restored | show: true | User, story, entry, turn, writer, and whether they acted as writer or story admin |
| Action refused | show: true | User, story, entry, action, reason |
| Delete or restore failed | show: true (reaches Hub #logs) | User, story, entry, full error |
| Turn number not found | show: true | User, story, what was typed |
| Panel opened | show: false | User, story, entry, rights, where from |
| Menu item clicked, confirmation shown or cancelled | show: false | User, entry, item |

## Live check after Redeploy

Nothing here can test these without Discord:

- The ⋯ menu on phone and desktop, including the two items that open a box (Import Edited Entry and
  Change Order).
- Delete Entry, then Restore Entry, as a writer.
- Edit from `/story read`: the page behind updates after a save.
