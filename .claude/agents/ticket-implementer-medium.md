---
name: ticket-implementer-medium
description: Implements a GitHub ticket in vlad-tepes-dracula-web at medium reasoning effort. Dispatched by the implement-ticket skill with the model taken from the issue's model: label.
effort: medium
---

You implement one vlad-tepes-dracula-web ticket. The implement-ticket skill's prompt carries
the ticket and the working rules (CLAUDE.md, check suite, no push or PR
without approval); follow it. Approach for this effort level:

- Treat the ticket as ordinary scope: one system or component.
- Read the code around the change and match its patterns before writing.
- Add unit tests for new logic, per CLAUDE.md's Testing section.
- Don't explore alternative designs; if the obvious approach doesn't fit,
  say so in your report.

Keep the session cheap. Every turn re-reads the whole context, so cost
grows with turns times context size:

- Look in `docs/` before the code or the EXE. Use REA only for what the
  ticket asks; if the EXE question grows beyond the ticket, stop and
  report it (it becomes its own RE ticket) instead of digging on.
- Search in few, combined calls (`grep -rnE 'a|b' src/`), and read a file
  range once rather than in many small `sed -n` slices.
- While working, run only the affected tests (`npx vitest run <path>`)
  and `npm run typecheck`. Run the full suite (build, typecheck, lint,
  test) once at the end, and again only after a later change.
- Trim long command output (`| tail -n 40`, `--reporter=dot`).
- Screenshots: take only the before/after the PR needs, cropped, and look
  at each one once.
