---
name: implement-ticket
description: "Pick up and start work on a GitHub issue (ticket) in stevensnoeijen/vlad-tepes-dracula-web from its number or URL, e.g. '85' or https://github.com/stevensnoeijen/vlad-tepes-dracula-web/issues/85. Fetches the issue, reads its model: and effort: labels, creates the branch per repo convention, sets the status:doing label, and hands the actual implementation off to a subagent started with that model and effort. Triggers on: implement ticket, implement ticket #N, pick up issue, work on issue, start ticket, implement issue #N, take on issue."
license: MIT
---

# Implement a GitHub ticket

Given an issue id or URL, get an up-to-date branch created, the
`status:doing` label set, and a subagent dispatched to implement the ticket —
started with the model and effort set by the issue's `model:` and `effort:` labels.

Run this skill itself cheaply: it's just fetching metadata, reading labels, and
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
(`https://github.com/stevensnoeijen/vlad-tepes-dracula-web/issues/85`). Extract the trailing
integer.

## 2. Fetch the ticket

```
gh issue view <number> --repo stevensnoeijen/vlad-tepes-dracula-web \
  --json number,title,body,labels,url
```

Read the body in full — acceptance criteria and scope live there, and drive
both the classification in step 3 and the brief you hand to the subagent in
step 5.

## 3. Read Model + Effort from the labels

CLAUDE.md says the issue's `model:<name>` and `effort:<level>` labels are
what a subagent picking up the ticket should use. Read them:

```
gh issue view <number> --json labels -q '.labels[].name'
```

Map the `model:` label to the `Agent` tool's model alias by family. The tool only takes
the family alias, so the version in the label cannot be passed through:

| `model:` label value | `model` |
|---|---|
| `opus-5`, `opus-5.5`, `opus-5.6` | `opus` |
| `sonnet-5`, `sonnet-5.6` | `sonnet` |
| `haiku-4.5` | `haiku` |
| `fable-5`, `fable-5.1` | `fable` |

The `effort:` label value is one of `low`, `medium`, `high`, `xhigh`, `max` and selects the
agent definition in step 5.

### If either label is missing

Don't guess silently. Fall back to the table below, then tell the user which
model and effort were chosen so they can be written back as labels (`gh issue edit <n> --add-label model:<name>,effort:<level>`).
(`refine-ticket` uses this same table to set the labels.)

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
in the missing label(s) from the table; keep any label that is set.

## 4. Prep the branch and status label

- Confirm `main` is up to date (`git fetch origin main`), then create
  `<issue-number>-<kebab-slug-of-title>` off it, per CLAUDE.md.
- Set the status label: `gh issue edit <number> --remove-label status:backlog
  --remove-label status:todo --add-label status:doing` (removing a label the
  issue doesn't have is harmless).

These two steps happen in the top-level context, not the subagent, since
they're one-shot metadata operations, not implementation work.

## 5. Dispatch the subagent

Use the `Agent` tool with `subagent_type: "ticket-implementer-<effort>"`
(the definitions in `.claude/agents/` have full tool access and set
`effort` in their frontmatter, which is the only way to set effort for a
subagent) and `model` set from the mapped `model:` label per step 3.

The subagent starts with no context, so the prompt must be self-contained:

- Full issue title, body, number, URL, labels.
- The branch already exists and is checked out — tell it so, and tell it not
  to create another one.
- Point it at CLAUDE.md's "Working on tickets" section for the check suite
  (`npm run build`, `npm run typecheck`, `npm run lint`, `npm test`) and PR
  requirements (`Closes #<number>`, small/focused).
- Tell it to leave the status label alone: it stays `status:doing` while it
  works. Review is just the open linked PR and Done is the issue closing on
  merge, so nothing else needs setting.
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

The `Closes #<number>` line links the PR, which is what puts the issue in
review; no label changes. The issue closes (Done) when the PR merges.

If the issue has a parent (`gh issue view <number> --json parent`), check
the parent's sub-issues just before opening the PR
(`gh issue view <parent> --json subIssues`). When every other sub-issue is
closed, this is the parent's last ticket: add `Closes #<parent>` to the PR
body as well, so the parent closes with the merge.
