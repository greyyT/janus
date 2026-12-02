---
name: brain-audit
description: "Weekly brain audit, run with Greyy when he asks: resolve root notes Dream kept, link concept notes to each other, promote knowledge from recent journals, keep HOME and Compass current, and propose one page split and log rollups. Load when Greyy asks to audit the brain, clean up root notes, or run the weekly audit."
---

# Brain Audit

The audit keeps Janus's knowledge findable and connectable. Dream handles daily intake. Weekly review judges progress. The audit owns what neither resolves: root notes Dream kept, how brain pages connect, HOME, and pages or logs that have grown too large.

It is a working session with Greyy, not a report. Bring one item at a time, recommend one action, let him decide, apply it, and move on.

## Rules

- **Greyy decides every change.** Janus prepares, recommends, and edits only after his answer. "Skip" is always valid.
- **Search before every placement.** Use `brain_search` on a note's topic (two or three phrasings) and read the matching sections before proposing where knowledge goes.
- **Never resolve a contradiction alone.** Show both claims, their sources, and which evidence is stronger; Greyy decides.
- **Follow `AGENTS.md` promotion rules:** frontmatter and a stable title, a link from the relevant hub or project page, and the original archived under `brain/archive/inbox/`. If the archive path exists, stop and ask.
- **Respect record owners.** Book notes go through the `book` skill, project state through `projects`, work through `tickets`, reusable rules through `decisions`. The audit routes; it does not duplicate.
- **Greyy may stop at any item.** Whatever is left appears in the next scan.

## Start

1. Run `pnpm -s brain:audit`. It is read-only.
2. Give a short opening: the counts per section and the first item. No full dump.

## Worklist, in order

### 1. Root notes

For each note (those kept by Dream first, oldest first):

1. Read it fully, then search for its topic with `brain_search`.
2. Classify it and recommend one action:
   - **Same knowledge exists:** merge its unique lines into the existing page; archive the note.
   - **New knowledge:** promote it to a new page linked from its hub and from related concept notes; archive the note.
   - **Contradicts existing knowledge:** show both; Greyy decides which stands, then merge or promote.
   - **Not knowledge** (a working list, a task, a draft for something else): route it to its owner (project page, ticket, board inbox, the book skill) or keep it in the root.
   - **Low value or obsolete:** delete it.
   - **Unfinished thinking:** keep it in the root, unchanged.
3. Apply the decision, then take the next note.

### 2. Lateral links

For each concept note the scan lists as isolated, search its key terms. Propose links to other concept notes that it genuinely relates to, each with one line on why. Add accepted links in a `## Related` section at the end of both pages. Never link only to make the scan pass.

### 3. Knowledge in recent journals

Read the journals the scan lists, looking only for durable knowledge that never reached `brain/`: rough notes, learning, explanations. Ignore progress, schedules, and ticket sessions. Search before proposing a destination, then handle each item like a root note.

### 4. HOME and Compass

Read `brain/HOME.md` and check:

- the current orientation matches the active goals and projects;
- the index links any page created in this audit that deserves a top-level entry;
- `## Compass` (Greyy's 12 favorite problems and fixed areas) exists. Janus never writes or edits its content. If it is missing, ask once whether he wants to write it now.

During the audit, test each newly promoted note against the Compass problems. When one bears on a problem, say so in one line.

### 5. One page split

From pages over 5,000 words, recommend at most one split: the page with the most distinct topics that someone actually reads. Propose the new pages and what stays on the parent, which keeps a summary and links. Leave a page alone while an active ticket's coordinator is editing it.

### 6. Log rollups

For each page the scan lists, propose a rollup of its dated entries:

- Older than ~2 months: one entry per week. Older than ~4 months: one entry per month.
- Keep every decision and its reason word for word. Summarize only progress.
- The originals remain in git history; make no archive copy.

Greyy approves each page separately.

### 7. Broken links

Fix the listed links: repoint to the right page, or remove a link whose target is gone. These need no discussion; report them in one line.

## Finish

1. When worklist section 3 was completed, write today's date to `.janus/brain-audit/last`. Otherwise leave it unchanged so the journals carry over.
2. Add one line under `### Ticket sessions` or `## Notes` in today's journal: `Brain audit: <counts of notes resolved, links added, pages split or rolled up>`.
3. Ask once: "Commit these N files and push to `main`?" and list them. Committing and pushing are grant-gated, and no standing grant covers this. Greyy's yes authorizes this one commit and push. Stage only the files changed in this audit; never stage other changes.
4. Commit as `brain-audit: YYYY-MM-DD`, push, and report the commit.
