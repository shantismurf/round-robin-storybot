# Docs Index

Master map of every doc in this repo. Categories are organized by lifecycle stage, so you
can tell what's current, what's outstanding, and what's historical without opening files.

`CLAUDE.md` stays at the repo root (Claude Code only auto-loads it from there) — everything
else lives under `docs/`.

---

## TODO.md — running backlog

[`TODO.md`](TODO.md) — short-bullet backlog and index. Anything plan-sized is linked out to
`plans/` rather than written inline here.

---

## changelogs/ — release history

[`changelogs/`](changelogs/) — two tiers, explained in its own
[README](changelogs/README.md).

| File | Summary |
|---|---|
| [INTERNAL.md](changelogs/INTERNAL.md) | Comprehensive backend record, newest first. Removed entries carry the reason. Provenance marked per era — git-derived from v3.2.1, Hub-post-derived before that, nothing before v2.0 |
| [public/](changelogs/public/) | Each Hub announcement verbatim as sent, one file per post, 2026-04-30 onward. Primary sources; corrections go in `INTERNAL.md` |
| [tools/hub-announcement-counter.html](tools/hub-announcement-counter.html) | Character counter for drafting a Hub broadcast: two boxes, one per embed, with Discord's limits. Open in any browser; "Copy both" output goes into `ANNOUNCEMENT` in `broadcast.js` |

---

## plans/ — proposed or in-progress features

Every file has a `Status` / `Created` / `Last Updated` (/ `Implemented`) header.

| File | Status | Summary |
|---|---|---|
| [PLAN-manage-entries-consolidation.md](plans/PLAN-manage-entries-consolidation.md) | Implemented | Manage Entries rebuilt to reuse the Edit engine (fixes truncation, Back-button, delete/restore); adds an author entry picker to `/story edit` |
| [PLAN-story-list-overhaul.md](plans/PLAN-story-list-overhaul.md) | Pending | `/story list` layout/filter overhaul |
| [PLAN-story-privacy.md](plans/PLAN-story-privacy.md) | Shelved 2026-09-22 | Writer-only (private) stories, create-only toggle |
| [PLAN-stored-word-counts.md](plans/PLAN-stored-word-counts.md) | Merged 2026-11-25 (PR #105), needs Redeploy | Each entry stores its word count, one save module for entry text, one entry footer everywhere (3.12.0) |
| [PLAN-staging-and-agent-on-vm.md](plans/PLAN-staging-and-agent-on-vm.md) | Planned 2026-10-12 | Staging bot and Claude Code on the Hetzner VM, walled off from production |
| [PLAN-hub-sharing.md](plans/PLAN-hub-sharing.md) | Deferred 2026-09-22 — partially implemented | Hub server story mirroring, consent, broadcast system |
| [hub-brainstorming.md](plans/hub-brainstorming.md) | — (companion notes) | Open questions/decisions feeding into PLAN-hub-sharing.md |
| [PLAN-panel-rework-and-ground-rules.md](plans/PLAN-panel-rework-and-ground-rules.md) | Partially Implemented (Parts 1/1b/1c/3 shipped 2026-08-21/22, v3.5.0; Ground Rules/Part 2 still pending) | Add/Manage panel Settings/Metadata split, Move Manage Users onto the panel, Ground Rules feature, Warnings checkbox conversion |
| [PLAN-first-run-experience.md](plans/PLAN-first-run-experience.md) | Partially Implemented — copy shipped 2026-09-22 | Stage 2 build plan: Join button on the creation announcement, first-setup welcome post, story start button, invite affordances, guided tutorial |
| [PLAN-starter-story.md](plans/PLAN-starter-story.md) | Built 2026-11-19, PR open | Starter story created on first `/storyadmin setup`: a stranger's opening entry, the admin gets Turn 2 |
| [PLAN-guided-starter-story.md](plans/PLAN-guided-starter-story.md) | Built 2026-12-15, PR open | The starter story's stranger stays and walks the admin through Turns 3 to 5 (3.16.1) |
| [PLAN-rejoin-after-leaving.md](plans/completed/PLAN-rejoin-after-leaving.md) | Built 2026-12-23 (3.16.5) | Writers who left can rejoin, removed writers cannot, and reopening an empty story makes the person reopening it the writer |
| [PLAN-turn-sync-on-mode-change.md](plans/completed/PLAN-turn-sync-on-mode-change.md) | Merged 2026-12-11 (PR #117, 3.15.0), needs Redeploy | A story mode change reaches the running turn: deadline, timer jobs, turn thread and welcome post, notices; turn start log lines |
| [PLAN-roundup-open-stories.md](plans/PLAN-roundup-open-stories.md) | Designed 2026-09-23, not built | An open-for-joining section in the weekly roundup, with up to five Join buttons and `/story list` as the overflow path |
| [PLAN-sequencing-and-priorities.md](plans/PLAN-sequencing-and-priorities.md) | Draft — awaiting review | Read across every plan and the TODO backlog: real status per plan, and a directed order of work built around the acquisition/activation funnels |
| [PLAN-help-system-redesign.md](plans/PLAN-help-system-redesign.md) | Draft — awaiting review | Help system rebuilt on Components V2, unified wiki/in-Discord architecture; its Phase 3 waits on the panel rework |
| [PLAN-marketing-and-listing.md](plans/PLAN-marketing-and-listing.md) | Draft — not approved | The pre-install funnel: listing, channels, admin-facing install doc, and the instrumentation needed to judge any of it |
| [PLAN-dm-support.md](plans/PLAN-dm-support.md) | Deferred indefinitely 2026-09-22 | Full DM-based story participation |
| [PLAN-series-system.md](plans/PLAN-series-system.md) | Idea — revisit | Group stories into a series with chapters |
| [PLAN-reactions-kudos.md](plans/PLAN-reactions-kudos.md) | Idea — revisit | Reaction-based kudos reposted to the story feed |

### plans/completed/ — implemented, kept for historical record

| File | Implemented | Summary |
|---|---|---|
| [PLAN-edit-panel-redesign.md](plans/completed/PLAN-edit-panel-redesign.md) | 2027-01-02 (3.17.0, PR open) | One rights-based edit panel on Components V2 with a ⋯ menu, writer delete and restore, Enter Turn Number and Deleted Entries on the entry list |
| [PLAN-plot-bunnies.md](plans/completed/PLAN-plot-bunnies.md) | 2026-12-13 | `/bunny` plot bunny list: add from the panel or by right-clicking a message, edit/delete own (Story Admins any), start a story from one, `plot_bunny` table |
| [PLAN-prompt.md](plans/completed/PLAN-prompt.md) | 2026-12-09 | `/prompt` random writing prompts with credited Flash Fiction Friday prompts, `prompt_library` synced from `db/prompt_files/`, weekly FFF fetch with Hub approval, brand and warning colour keys |
| [PLAN-copyedit-round-trip.md](plans/completed/PLAN-copyedit-round-trip.md) | 2026-10-23 | The editing revamp shipped as 3.10.0: Add Page, the plain-text entries export, `entry_order` as the reading order, Change Order and Change Writer with a change log, and the file round trip one turn at a time or the whole story at once |
| [PLAN-ao3-to-pen-name-rename.md](plans/completed/PLAN-ao3-to-pen-name-rename.md) | 2026-07-01 | `AO3_name` column/field renamed to `pen_name` throughout |
| [PLAN-mention-display-text.md](plans/completed/PLAN-mention-display-text.md) | 2026-08-26 | `@user`/`#channel`/`@role` mentions in story entries resolved to plain display text at write time; covers Discord's channel-obfuscation change |
| [PLAN-rating-barrier-migration.md](plans/completed/PLAN-rating-barrier-migration.md) | 2026-07-10 | Story thread migration when rating crosses the NR/M barrier |
| [PLAN-help-faq-hub-sync.md](plans/completed/PLAN-help-faq-hub-sync.md) | 2026-07-01 | Help content synced to Hub FAQ forum posts |
| [PLAN-guild-event-funnel.md](plans/completed/PLAN-guild-event-funnel.md) | 2026-09-24 | `guild_event` funnel table + `logGuildEvent()` helper for install-to-activation instrumentation |

---

## audits/ — point-in-time audit reports (historical)

| File | Summary |
|---|---|
| [Audit_Plan.md](audits/Audit_Plan.md) | Methodology for the Silo-Sprint audit (kicks off Silos 1–5) |
| [Audit_Silo_1.md](audits/Audit_Silo_1.md) | Gateway/Config findings |
| [Audit_Silo_2.md](audits/Audit_Silo_2.md) | Story Management findings |
| [Audit_Silo_3.md](audits/Audit_Silo_3.md) | Admin findings |
| [Audit_Silo_4.md](audits/Audit_Silo_4.md) | UX findings |
| [Audit_Silo_5.md](audits/Audit_Silo_5.md) | Engine findings |
| [Audit_Final_Report.md](audits/Audit_Final_Report.md) | Completion summary of Silos 1–5 |
| [Fable_Audit_2026-07.md](audits/Fable_Audit_2026-07.md) | Audit of code changed since Silo 5; supersedes archive/LOGIC_ERRORS_REPORT.md |
| [Fable_Audit_Fix_Progress.md](audits/Fable_Audit_Fix_Progress.md) | Progress log fixing Fable Audit findings — status per TODO.md |
| [Onboarding_Review_2026-09.md](audits/Onboarding_Review_2026-09.md) | New-admin onboarding review: the path from install to a multi-writer story, and where it loses people |

---

## reference/ — living docs, kept in sync with code

| File | Summary |
|---|---|
| [system_roadmap.md](reference/system_roadmap.md) | Exported functions, state maps, event routing |
| [config_roadmap.md](reference/config_roadmap.md) | Manifest of all database-stored config keys |
| [ux_roadmap.md](reference/ux_roadmap.md) | Application workflows and interface structure |
| [help_style_guide.md](reference/help_style_guide.md) | Style standard for the twelve help pages: emoji rules, structure conventions, and the drift still to fix |
| [discordjs_reference.md](reference/discordjs_reference.md) | Verified discord.js API notes — check before trusting training data |
| [autocomplete-sort-filter-reference.md](reference/autocomplete-sort-filter-reference.md) | Filter/sort rules per `/story` autocomplete subcommand |
| [HOSTING.md](reference/HOSTING.md) | Production hosting (Hetzner + Coolify): deploy, config, database, backups |
| [DB-ACCESS.md](reference/DB-ACCESS.md) | Querying the production database from a laptop: MySQL Workbench over SSH, a read-only login, and the by-hand backup |
| [PRIVACY_POLICY.md](reference/PRIVACY_POLICY.md) | User-facing Privacy Policy & ToS (canonical source is `privacy-policy.js`) |
| [TOPGG_LISTING.md](reference/TOPGG_LISTING.md) | top.gg listing: install link, listing text (styled HTML in `topgg-description.html`), slash command array to paste |

---

## help/ — assembled FAQ content

`faq-page-*.md` files are posted as Hub FAQ forum threads via `faq.js`; `faq-all-pages-sql.md`
is the combined SQL-ready source.

- [faq-page-1-overview.md](help/faq-page-1-overview.md)
- [faq-page-2-story-creation.md](help/faq-page-2-story-creation.md)
- [faq-page-3-managing.md](help/faq-page-3-managing.md)
- [faq-page-4-writer-commands.md](help/faq-page-4-writer-commands.md)
- [faq-page-5-admin-commands.md](help/faq-page-5-admin-commands.md)
- [faq-all-pages-sql.md](help/faq-all-pages-sql.md)

---

## archive/ — superseded, kept for historical reference only

| File | Superseded by |
|---|---|
| [LOGIC_ERRORS_REPORT.md](archive/LOGIC_ERRORS_REPORT.md) | `audits/Fable_Audit_2026-07.md` (self-marked SUPERSEDED) |
| [draftsystem_roadmap.md](archive/draftsystem_roadmap.md) | `reference/system_roadmap.md` |
| [help page 1.txt](archive/help%20page%201.txt), [help page 2.txt](archive/help%20page%202.txt), [help page 3.txt](archive/help%20page%203.txt) | `help/faq-page-*.md` |
