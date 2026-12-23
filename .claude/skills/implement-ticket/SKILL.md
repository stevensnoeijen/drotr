---
name: implement-ticket
description: "Pick up and start work on a GitHub issue (ticket) in stevensnoeijen/drotr from its number or URL, e.g. '85' or https://github.com/stevensnoeijen/drotr/issues/85. Fetches the issue, reads its Project Model and Effort fields, creates the branch per repo convention, moves the Project status to 'Doing' (and to 'Review' once its PR is created), and hands the actual implementation off to a subagent started with that model and effort. Triggers on: implement ticket, implement ticket #N, pick up issue, work on issue, start ticket, implement issue #N, take on issue."
license: MIT
---

# Implement a GitHub ticket

Given an issue id or URL, get an up-to-date branch created, the Project
status moved to "Doing", and a subagent dispatched to implement the ticket —
started with the model and effort set on the issue's Project fields.

Run this skill itself cheaply: it's just fetching metadata, reading Project fields, and
delegating. Don't do the implementation work in this top-level context.

- The thread running this skill should be on a cheap model (Sonnet, low
  effort). The ticket's Model and Effort go to the subagent, not to this
  context.
- Keep this context small: don't read code, run the check suite, take
  screenshots or write the PR body here. Every follow-up (fixes, the
  push, the PR with its screenshots, review changes) goes back to the
  same subagent with `SendMessage`, so its context is reused rather than
  rebuilt here.

## 1. Resolve the issue number

Accept either a bare number (`85`) or a full URL
(`https://github.com/stevensnoeijen/drotr/issues/85`). Extract the trailing
integer.

## 2. Fetch the ticket

```
gh issue view <number> --repo stevensnoeijen/drotr \
  --json number,title,body,labels,url
```

Read the body in full — acceptance criteria and scope live there, and drive
both the classification in step 3 and the brief you hand to the subagent in
step 5.

## 3. Read Model + Effort from the Project

CLAUDE.md says the issue's `Model` and `Effort` Project fields are what a
subagent picking up the ticket should use. Look them up (drotr Project,
number 3, owner `stevensnoeijen`):

```
gh api graphql -f query='{repository(owner:"stevensnoeijen",name:"drotr"){issue(number:<number>){projectItems(first:5){nodes{project{number} fieldValues(first:20){nodes{... on ProjectV2ItemFieldSingleSelectValue{name field{... on ProjectV2SingleSelectField{name}}}}}}}}}}'
```

Use the item whose `project.number` is 3 and read the single-select values
named `Model` and `Effort`.

Map `Model` to the `Agent` tool's model alias by family. The tool only takes
the family alias, so the version in the field cannot be passed through:

| `Model` option | `model` |
|---|---|
| `opus-5`, `opus-5.5`, `opus-5.6` | `opus` |
| `sonnet-5`, `sonnet-5.6` | `sonnet` |
| `haiku-4.5` | `haiku` |
| `fable-5`, `fable-5.1` | `fable` |

`Effort` is one of `low`, `medium`, `high`, `xhigh`, `max` and selects the
agent definition in step 5.

### If either field is empty

Don't guess silently. Fall back to the table below, then tell the user which
model and effort were chosen so they can be written back to the Project.
(`refine-ticket` uses this same table to set the fields.)

| Signal | Model | Effort |
|---|---|---|
| `type:chore`, mechanical/well-scoped (config, CI, rename, single-file cleanup) | `sonnet` | `medium` |
| `type:feature`, ordinary scope within one roadmap phase | `sonnet` | `medium` |
| `type:feature` spanning multiple systems, new architecture, or phase 5+ asset pipeline | `opus` | `high` |
| `type:research` (reverse-engineering, format decoding, investigation) | `opus` | `high` |
| Ambiguous/underspecified scope, or body says "investigate", "design", "explore approaches" | `opus` | `high` |
| Anything else | `sonnet` | `medium` |

Pick the first matching row; when in doubt prefer the cheaper one.
Keep `opus` / `high` for research and for work that crosses several
systems: those subagents ran 200–290 turns per ticket, many times the
cost of a `sonnet` / `medium` one. A ticket that only needs a small piece
of EXE research gets `sonnet` / `medium`, and the research goes into a
separate RE ticket if it grows. Only fill
in the missing field(s) from the table; keep any field that is set.

## 4. Prep the branch and Project status

- Confirm `main` is up to date (`git fetch origin main`), then create
  `<issue-number>-<kebab-slug-of-title>` off it, per CLAUDE.md.
- Move the issue's GitHub Project status to "Doing" (`gh project item-edit`
  or the equivalent for however this repo's Project is set up — check with
  `gh project list`/`gh issue view --json projectItems` if unsure). The
  Project is `drotr` (number 3, owner `stevensnoeijen`); its Status options
  are Backlog, Todo, Doing, Review, Done.

These two steps happen in the top-level context, not the subagent, since
they're one-shot metadata operations, not implementation work.

## 5. Dispatch the subagent

Use the `Agent` tool with `subagent_type: "ticket-implementer-<effort>"`
(the definitions in `.claude/agents/` have full tool access and set
`effort` in their frontmatter, which is the only way to set effort for a
subagent) and `model` set from the mapped `Model` field per step 3.

The subagent starts with no context, so the prompt must be self-contained:

- Full issue title, body, number, URL, labels.
- The branch already exists and is checked out — tell it so, and tell it not
  to create another one.
- Point it at CLAUDE.md's "Working on tickets" section for the check suite
  (`npm run build`, `npm run typecheck`, `npm run lint`, `npm test`) and PR
  requirements (`Closes #<number>`, small/focused).
- Tell it to leave the Project status alone: it stays "Doing" while it
  works. Moving it to "Review" (on PR creation) and "Done" (on merge) happens
  outside the subagent, per step 7 and CLAUDE.md.
- Tell it explicitly to stop after committing locally and getting the check
  suite green, and NOT to `git push` or `gh pr create` on its own — pushing
  a branch and opening a PR are visible, hard-to-reverse actions and need
  the user's explicit go-ahead first, even though the rest of the ticket is
  delegated. It should report back with the finished, locally-committed
  work and wait.
- Tell it that its last step, after the implementation is otherwise
  finished and the check suite is green but **before it reports back as
  done** (i.e. before any PR gets created from this work — that's the
  whole point of doing it last), is the ticket-id-reference check below.

### Last step before the PR: check for references to this ticket

Per CLAUDE.md, code may reference a *future* ticket id (`#<this ticket's
number>`) as a marker for work this ticket now completes. Bake this into
the subagent's instructions as its final action:

- Grep the codebase for `#<issue-number>` (e.g. `grep -rn '#<number>\b'
  src/`).
- For each hit, decide:
  - The ticket is now fully implemented at that spot — remove the
    reference (and, per CLAUDE.md, don't replace it with a new ticket-id
    citation — rewrite the rationale in prose if it's still needed).
  - The hit reveals scope the ticket didn't cover — do **not** silently
    implement or silently leave it. Ask the person in charge: surface it in
    its final report, quoting the comment and pointing out where the
    ticket's description doesn't cover it, rather than guessing which way
    to resolve it.
- Only once this check is done (references resolved or flagged) does the
  subagent report back as finished — this is what "done" means before a PR
  is created from this work.

## 6. Report back

Summarize for the user: issue number/title, branch name, model/effort
chosen and why, and that the subagent is running (agent id/name so it can be
resumed via `SendMessage` if the user wants to check progress later).

## 7. Push and open the PR only after approval

When the subagent reports back with the implementation done and checks
green, confirm its report covered the ticket-id-reference check from step 5
(references removed, or flagged questions surfaced) — if it didn't, send it
back to do that before proceeding. Do not push or open the PR yourself
either. Show the user a summary
of what it did and explicitly ask for approval to push the branch and open
the PR. Only run `git push`/`gh pr create` (or resume the subagent to do so)
after they confirm; resume the subagent with `SendMessage` to do it,
including the PR screenshots, rather than doing it in this context. The PR title must be prefixed with the ticket id:
`gh pr create --draft --title "#<issue-number> <title>" --body-file <file>`.

Right after `gh pr create` succeeds (draft or not), move the issue's Project
status to "Review", the same way step 4 set "Doing": look up the item and
the Status field's "Review" option id with `gh project item-list 3 --owner
stevensnoeijen --format json` / `gh project field-list 3 --owner
stevensnoeijen --format json`, then `gh project item-edit --project-id
<PVT_...> --id <PVTI_...> --field-id <Status field id>
--single-select-option-id <Review option id>`. It moves to "Done" once the
PR merges.
