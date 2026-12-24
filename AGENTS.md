# AGENTS.md

Guidance for coding agents (Claude Code, Codex, etc.) and contributors working in this repository.

## Start from the original game

- Start every feature from what the original game does. Look in `docs/` first;
  where that has no answer, analyse `DRACULA.EXE`
  (`docs/REVERSE_ENGINEERING.md`). Build that behaviour unless the person or
  the ticket says otherwise.
- If the EXE can't answer it either, say so and treat what you build as our
  own choice.
- `docs/DIFFERENCES.md` lists every feature where the remake differs from the
  original EXE. **Always update it** in the same PR (and the same commit as the
  change, where practical) whenever a change makes the remake behave or look
  different from the EXE, whether on purpose, as our own choice where the EXE
  gives no answer, or as a gap left for later. This applies to follow-up
  changes asked for during review too. A change that restores the original's
  behaviour removes or narrows its entry. Check it before opening a PR.

## Working on tickets

- Every ticket (GitHub issue) is implemented on its own branch, created from
  an up-to-date `main`. Never commit ticket work directly to `main`.
  - Branch name: `<issue-number>-<kebab-case-slug-of-title>`, e.g.
    `75-replace-build-toolchain`.
- Tickets are plain GitHub issues; there is no GitHub Project. Status is a
  label while the issue is open: `status:backlog`, `status:todo`,
  `status:doing`. Don't set a status label when creating an issue; the
  agent (the `implement-ticket` skill) sets `status:doing` when it picks the
  ticket up.
  "Review" is not a label: the issue is in review while it has an open linked
  PR (draft PRs included). "Done" is the issue being closed (the PR merging
  closes it).
- Before opening a PR, check that `docs/DIFFERENCES.md` covers every
  difference from the EXE the branch adds or removes (see above).
- Before opening a PR, run the full local check suite and confirm it's green:
  - `npm run build`
  - `npm run typecheck`
  - `npm run lint`
  - `npm test`
- Always open a PR as a draft first (`gh pr create --draft`), so the PR
  preview deploy doesn't run yet; mark it ready for review once it's done.
- When a PR changes something visible (a screen, the battle, UI), add
  screenshots to its description, or a GIF for motion or interaction. Show
  before and after side by side when the change alters something that
  already existed. Commit the images to the `pr-assets` branch (an orphan
  branch that is never merged) under `<pr-number>/`, and link them as
  `https://raw.githubusercontent.com/stevensnoeijen/vlad-tepes-dracula-web/pr-assets/<pr-number>/<file>`.
  Never commit them to `main` or to a feature branch.
  `pr-assets` is never cleaned up, rewritten or force-pushed: merged PRs
  keep linking to its images. Link images at a commit SHA rather than the
  branch name, and keep them small (crop PNGs, keep GIFs short), since
  every image stays in the repository for good.
  Take and add these screenshots yourself as part of creating the PR,
  without asking first: run the dev server (`npm run dev:test`) for the
  branch, and for "before" a temporary `git worktree` of `main`. Capture
  the screen with a throwaway Playwright script, reaching it through a test
  scenario (temporarily patched locally if needed, never committed). Look
  at the images before posting them: they are also a check that the change
  works in the real app.
- Open the PR against `main` and reference the issue it closes (e.g.
  `Closes #75`). Prefix the PR title with the ticket id: `#<issue-number> <title>`.
- If the issue has a parent and every other sub-issue of that parent is
  already closed, this PR is the parent's last ticket: also add
  `Closes #<parent-number>` to its body, so the parent closes when the PR
  merges. Check it with
  `gh issue view <parent> --json subIssues` just before opening the PR.
- When creating or editing issue/PR bodies via `gh`, write the body to a file
  in the scratchpad and pass `--body-file` instead of inline `--body`. Inside
  a quoted heredoc (`<<'EOF'`), never escape backticks or `$` — no escaping is
  needed. After creation/edit, verify the body with `gh issue view N --json body`
  to confirm no stray `` \` `` appears.
- Anything Claude posts on GitHub (issue/PR comments, PR and issue
  descriptions, review comments, or any other message) ends with a line
  saying it was written by Claude, with the model and reasoning effort,
  e.g. `🤖 Written by [Claude Code](https://claude.com/claude-code) (Opus 5.5, effort: high)`.
  This one line replaces the generic "Generated with Claude Code" footer.
- Prefer small, focused PRs scoped to a single issue over bundling multiple
  tickets together.
- Commit in small, atomic commits rather than one large commit per ticket:
  group each commit around one logical change (a fix, a feature slice, a
  follow-up correction), and make sure the check suite is green at each
  commit — never leave a commit that doesn't build, typecheck, lint, and
  pass tests on its own. If work-in-progress needs setting aside mid-change,
  use a WIP commit or stash rather than committing a broken intermediate
  state to the branch.
- Every issue, when created and whenever its scope is substantively updated,
  has exactly one `model:<name>` label (e.g. `model:opus-5.5`,
  `model:sonnet-5`) and exactly one `effort:<low|medium|high|xhigh|max>`
  label, reflecting the ticket's current scope. This is the model/effort a
  subagent picking up the ticket should use. Replace the old label when the
  scope changes (`gh issue edit N --remove-label ... --add-label ...`).
- Don't cite ticket ids (`#NNN`) in code comments, JSDoc, or test/describe/it
  names as a way to explain rationale — they rot once the issue closes,
  and `git blame`/`git log` already point back to the ticket that introduced
  a change. Write the rationale in prose instead.
  - Exception: a reference to a **future, not-yet-implemented** ticket is
    fine when it marks a spot that a later piece of work will revisit or
    extend (e.g. "this handles case A only; case B lands in #88"). Remove
    that reference once the referenced ticket is implemented — see the
    "Picking up a ticket" cleanup step below.

- Every new keybinding is checked against the browser first: is the chord one
  the browser keeps (Ctrl+T, Ctrl+N, Ctrl+W, Ctrl+F4), or one it acts on unless the page
  calls `preventDefault()` (F1, F5, Ctrl+H, F12...)? Record it in
  `docs/BROWSER_KEYS.md`, and in `docs/DIFFERENCES.md` if the original's key is
  lost. Try it in a real browser.

## File naming

- All new code file names (source files, test files, scripts) use
  kebab-case, e.g. `unit-health-bar.tsx`, `pathfinding-grid.ts`. This does
  not apply to documentation files — keep their existing casing (e.g.
  `README.md`, `BEHAVIOURTREES.md`).
- Existing non-kebab-case code files may be renamed opportunistically when
  you're already touching them, but renaming purely for style is not itself
  worth a PR — don't go out of your way to do it.

## Maps and scenarios

- Maps are the original county `.MAP` files, decoded at start-up from
  `public/assets/maps/` by `src/game/formats/map.ts`; there is no map editor
  format in between. A battle's terrain, castle buildings and garrisons come
  from the county and the campaign state.
- Test scenarios (`src/game/scenarios`) start a set situation on Fagaras right
  away: a battle (siege defence or offence) or a council. They are only in
  the bundle where `VITE_TEST_SCENARIOS=true` (`npm run dev:test`, PR
  previews) and are reached from the Load screen. Scenario ids that exist to
  exercise the engine or harness itself, not to demonstrate a real gameplay
  setup, are prefixed `test-` (or, for the single general-purpose engine
  scenario, exactly `test`).

## Stack

- React 19 + PixiJS (imperative canvas mount) + `miniplex` ECS, built with
  Vite, TypeScript, and Vitest. Tailwind CSS v4 for any UI chrome outside the
  canvas.
- PixiJS is only for the real-time strategy part: the battle map, its units
  and the battle panel drawn on that canvas. Menus, dialogs, the turn-based
  council and timed screens (intro, cinematics, credits) are React DOM
  screens. Lay them out on the original's 640×480 grid and scale them
  pixel-exact rather than moving them to Pixi.
- No Vue or `sim-ecs` code should be reintroduced; that stack was fully
  removed in favor of the React/Pixi/miniplex stack.

## Testing

- Vitest is the test runner (`npm test`, `npm run test:coverage`). Place unit
  tests next to the code they cover or under `src/test/` for shared harness
  code.
- Every other kind of test lives under `test/<kind>/`. End-to-end tests are
  Playwright specs in `test/e2e/` (`*.e2e.ts`, `npm run test:e2e`).
- New engine systems (movement, combat, perception, etc.) should ship with
  unit tests for their core logic, independent of PixiJS rendering.

## Layout and layering

- `src/engine/` is the reusable engine: grid and A*, fog, the ECS world and
  system loop, generic unit systems, camera, input, Pixi render layers, audio
  and art sheets. It has no Dracula knowledge and **never imports from
  `src/game/`**.
- `src/game/` is the Dracula game on top of it: file formats, data read from
  the EXE, the campaign (council, Sultan AI, upkeep, saves), the battle rules
  as systems, and the React screens. It may import the engine.
- `scripts/assets/` is the build-time pipeline that decodes the original CDs
  into `public/assets/` (`npm run assets`, see `docs/ASSETS.md`). The CDs
  themselves (`.cd*/`) are never committed; the decoded output is.
- `docs/` holds the reverse-engineered rules and formats; a rule ported from
  the EXE cites its function address in a comment and has a test with the
  original's numbers (see `docs/REVERSE_ENGINEERING.md`).

## Roadmap awareness

Phases 1-6 of the engine rewrite are done: the React + Pixi + miniplex stack,
primitive rendering, movement and pathfinding, real-time combat, the original
asset pipeline and the integration of the original art, sound and cinematics.
The work now is **matching the original game**, in this order of preference:

1. **Battle fidelity** — battle rules, orders, projectiles, hotkeys and
   panels follow the EXE (`docs/EXE_BATTLE_ENGINE.md`, `docs/PROJECTILES.md`).
2. **Campaign** — the council, weekly turn, Sultan attacks and garrisons,
   upkeep, constructions, spies, events and saves, in `src/game/campaign`
   (`docs/CAMPAIGN_RULES.md`). `docs/EXE_FORMATS.md` lists what is still
   unknown.
3. **Polish and unrecovered details** — the open questions in
   `docs/EXE_FORMATS.md`, test scenarios, and anything the remaining open
   issues describe.

New generic mechanics (anything with no Dracula knowledge) go in
`src/engine`; anything that knows about counties, unit types or the EXE's
rules goes in `src/game`. When picking up a ticket, check the engine/game
split first.
