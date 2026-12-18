---
name: orchestrate-tickets
description: "Orchestrate implementing several open GitHub issues (tickets) in stevensnoeijen/drotr at once: collect the candidate tickets, work out how they affect each other (shared files, dependencies, merge conflicts), choose an order and which ones run in parallel, independent or stacked, then start each ticket in its own thread with the implement-ticket skill, and record blockers and stacking in the PRs. Triggers on: orchestrate tickets, implement open tickets, implement all ready tickets, work through the backlog, run tickets in parallel, implement tickets #A #B #C."
license: MIT
---

# Orchestrate open tickets

Plan and run the implementation of several tickets. Each ticket is built in
its own thread with the `implement-ticket` skill; this skill only decides
**what runs when, on which base branch**, and keeps the PRs' blockers
straight. Don't implement tickets in this context.

## 1. Collect the tickets

- Use the tickets the person names. If none are named, take the open
  issues on the drotr Project (number 3, owner `stevensnoeijen`) with
  status **Todo**, and skip Backlog, Doing, Review and Done.
- For each ticket, fetch the body and its Project `Model` and `Effort`
  (same GraphQL query as `implement-ticket` step 3).
- Skip tickets that say they are blocked on something outside the repo
  (for example a rip or an answer only the person has), and list them in
  the plan as skipped, with the reason.
- Also list the open PRs (`gh pr list --state open`) and the files each
  one changes (`gh pr diff N --name-only`). Unmerged work is part of the
  picture.

## 2. Work out how they affect each other

For each ticket, estimate what it will touch. Use what the body says
("after #N", "depends on", "part of #P") and the code it names, and grep
for the modules involved. Then classify every pair:

| Relation | Signal | Plan |
|---|---|---|
| **Depends on** | B needs code or data that A adds, or B's body says "after #A" | B is **stacked** on A: B's branch starts from A's branch, and B's PR targets A's branch. |
| **Same files** | Both change the same functions or the same few lines | **Sequential**: B starts from `main` once A's PR is merged, or is stacked on A if waiting would stall work. |
| **Same file, other parts** | Both touch one file, in different places | **Parallel** from `main`. Note that whichever merges second needs a rebase. |
| **Independent** | No shared files or data | **Parallel** from `main`. |
| **Depends on an open PR** | B needs an unmerged PR's work | Stack B on that PR's branch, or wait for it to merge. |

Prefer parallel work from `main`. Stack only for a real dependency, and
keep stacks short (two or three PRs). A deep stack means many rebases
whenever a lower PR changes.

## 3. Propose the plan and confirm

Show the person a table before starting anything:

| Order | Ticket | Base branch | Runs | Blocked by | Model / effort |
|---|---|---|---|---|---|

- Order is the merge order.
- Runs: parallel, after a merge, or stacked.
- Model / effort come from the Project fields.

Include the skipped tickets and the reason for each. Ask for approval with
the host's approval card (see `AGENTS.md` and the global instructions),
because starting threads and creating branches is visible work. Change the
plan if the person asks.

## 4. Start the threads

Start one thread per ticket that can start now. Never start one before its
base branch exists.

- **Thread:** a new top-level thread per ticket, with its own git worktree.
  In T3 Code, use `create_threads` or `t3_thread_launch` with
  `workspaceStrategy` set to a worktree. Elsewhere, use the host's way to
  start a separate agent session in its own worktree.
- **Thread model:** start the thread on Sonnet at low effort (in T3 Code,
  `modelSelection` `{"model": "claude-sonnet-5-5", "options": [{"id":
  "effort", "value": "low"}]}`), whatever the ticket's Model field says.
  The thread only runs `implement-ticket`, which reads the fields and
  starts the implementing subagent with the ticket's model and effort.
  Inheriting this orchestrator's model makes every wrapper turn cost
  the orchestrator's model.
- **Base:**
  - For independent work: the default branch `origin/main`, with
    `startFromOrigin`.
  - For a stacked ticket: its parent ticket's branch, pushed to origin
    first.
- **Prompt:** run the `implement-ticket` skill for `#<n>`, and include:
  - the base branch to create the ticket branch from, if it isn't `main`;
  - the plan row (what it is stacked on or blocked by, and which tickets
    run next to it and touch nearby code);
  - the rule from `implement-ticket`: commit locally, keep the checks
    green, and don't push or open a PR without the person's approval;
  - **how to report back to this orchestrating thread:** give its id or
    link and how to message it: `t3_thread_send` to this thread. The
    ticket thread sends a short message here:
    - when the ticket is **ready**: committed locally, checks green, waiting
      for approval to push. The message holds the summary, the branch,
      the commits, and anything left open;
    - when its **PR is open**: the PR link, base branch, and draft state;
    - when it is **blocked**: what it needs.
    The ticket thread does not ask the person itself.
- Tickets that wait for a merge get started later (step 6). Don't start
  them early on `main`.

## 5. Open the PRs with their blockers

The ticket threads report here (step 4); this thread is where the
person follows the work. When a thread reports its ticket **ready**:

1. Relay its summary to the person, and ask for approval to push and open
   the PR, as `implement-ticket` step 7 does.
2. After approval, tell that thread to push and open the PR as below, or
   open it from here.
3. When the thread reports the **PR open** (draft included), set its
   ticket's Project status to Review (if the thread hasn't already), link
   the PR here (in T3 Code, `link_pull_request`), update the plan table,
   and tell the person.

The PR is opened as follows:

- **Draft first** (`gh pr create --draft`), titled `#<n> <title>`, with
  `Closes #<n>`, the sign-off line from `AGENTS.md`, and screenshots for
  visible changes.
- **Stacked:**
  - Open it with `--base <parent-branch>`.
  - Start the body with `Stacked on #<parent PR>. Merge that first; this PR
    then retargets to main.`
- **Blocked without stacking:** start the body with `Blocked by #<PR or
  issue>: <why>`. Add a GitHub issue dependency too when it fits: the
  issue's "Blocked by" relationship, via the REST API `issues/{n}/dependencies/blocked_by`.
- **Same file, other parts:** add `Rebase after #<PR> merges (both change
  <file>)`.
- **Order:** keep a comment or section on the parent issue (for example
  #385) with the current merge order, and update it as PRs open and merge.

## 6. Keep it moving

When a PR merges, as the person reports or as a check of the PR's state
shows:

- Set its ticket's Project status to Done.
- Retarget stacked children to `main` (`gh pr edit <n> --base main`),
  rebase them onto `origin/main`, and force-push with lease.
- Rebase any PR marked "rebase after" this one. Resolve conflicts by
  keeping both changes' intent. Run the full check suite, and report what
  you merged by hand.
- Start the tickets that were waiting for this merge (step 4).
- Remove blocker notes that no longer apply from the PR bodies.

Never merge PRs yourself unless the person asks. Report the next merge
order after each change.

## 7. Report

After starting the threads, and after each later step, give the person:

- the plan table with live status (running, ready, PR open, merged), updated whenever a ticket thread reports;
- the links to each thread and PR;
- the next action that needs them, such as an approval to push or a merge.
