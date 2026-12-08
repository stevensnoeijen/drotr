# AGENTS.md

Guidance for coding agents (Claude Code, Codex, etc.) and contributors working in this repository.

## Working on tickets

- Every ticket (GitHub issue) is implemented on its own branch, created from
  an up-to-date `main`. Never commit ticket work directly to `main`.
  - Branch name: `<issue-number>-<kebab-case-slug-of-title>`, e.g.
    `75-replace-build-toolchain`.
- Move the issue's GitHub Project status to "Doing" when you start
  implementing it, to "Review" as soon as its PR is created (draft PRs
  included), and to "Done" once the PR merges.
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
  `https://raw.githubusercontent.com/stevensnoeijen/drotr/pr-assets/<pr-number>/<file>`.
  Never commit them to `main` or to a feature branch.
  `pr-assets` is never cleaned up, rewritten or force-pushed: merged PRs
  keep linking to its images. Link images at a commit SHA rather than the
  branch name, and keep them small (crop PNGs, keep GIFs short), since
  every image stays in the repository for good.
- Open the PR against `main` and reference the issue it closes (e.g.
  `Closes #75`). Prefix the PR title with the ticket id: `#<issue-number> <title>`.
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
  has the drotr GitHub Project's `Model` and `Effort` custom fields set to
  reflect the ticket's current scope. This is the model/effort a subagent
  picking up the ticket should use.
- Don't cite ticket ids (`#NNN`) in code comments, JSDoc, or test/describe/it
  names as a way to explain rationale — they rot once the issue closes,
  and `git blame`/`git log` already point back to the ticket that introduced
  a change. Write the rationale in prose instead.
  - Exception: a reference to a **future, not-yet-implemented** ticket is
    fine when it marks a spot that a later piece of work will revisit or
    extend (e.g. "this handles case A only; case B lands in #88"). Remove
    that reference once the referenced ticket is implemented — see the
    "Picking up a ticket" cleanup step below.

## File naming

- All new code file names (source files, test files, scripts) use
  kebab-case, e.g. `unit-health-bar.tsx`, `pathfinding-grid.ts`. This does
  not apply to documentation files — keep their existing casing (e.g.
  `README.md`, `BEHAVIOURTREES.md`).
- Existing non-kebab-case code files may be renamed opportunistically when
  you're already touching them, but renaming purely for style is not itself
  worth a PR — don't go out of your way to do it.

## Maps and scenarios

- Maps (`src/game/maps`) and scenarios (`src/game/scenarios`) are chosen
  independently, via `?map=<id>` and `?scenario=<id>` on `/game`. A map
  supplies terrain and named, team-agnostic spawn points (a spawn is just a
  location — it has no team or unit type of its own). A scenario decides
  what to spawn at which of the map's spawn points, and for which team
  (`claimSpawn` in `~/game/systems/spawn-system`), plus any other world
  setup.
- Scenario ids that exist to exercise the engine or harness itself — not to
  demonstrate a real gameplay setup — are prefixed `test-` (or, for the
  single general-purpose engine scenario, exactly `test`).

## Stack

- React 19 + PixiJS (imperative canvas mount) + `miniplex` ECS, built with
  Vite, TypeScript, and Vitest. Tailwind CSS v4 for any UI chrome outside the
  canvas.
- PixiJS is only for the real-time strategy part: the battle map, its units
  and the battle panel drawn on that canvas. Menus, dialogs, the turn-based
  council and timed screens (intro, cinematics, credits) are React DOM
  screens. Lay them out on the original's 640×480 grid and scale them
  pixel-exact rather than moving them to Pixi.
- No Vue or `sim-ecs` code should be reintroduced — that stack was fully
  removed (#76) in favor of the React/Pixi/miniplex stack (#75, #77-#80).

## Testing

- Vitest is the test runner (`npm test`, `npm run test:coverage`). Place unit
  tests next to the code they cover or under `src/test/` for shared harness
  code.
- Every other kind of test lives under `test/<kind>/`. End-to-end tests are
  Playwright specs in `test/e2e/` (`*.e2e.ts`, `npm run test:e2e`).
- New engine systems (movement, combat, perception, etc.) should ship with
  unit tests for their core logic, independent of PixiJS rendering.

## Roadmap awareness

The engine rewrite follows the phased plan below; keep new work aligned with the current phase instead of jumping ahead:

1. **Stack** — React + Pixi v8 + miniplex foundation (routing, ECS
   bootstrap, URL-param test-case harness).
2. **Primitive foundations** — Tiled map rendered as colored-rectangle
   primitives, units as shapes with health bars, click/drag selection, pan
   and zoom.
3. **Movement, pathfinding and flocking** — A* over the Tiled collision
   grid, per-unit speed, boids steering, formation-based group orders.
4. **Real-time combat** — perception/auto-targeting, cooldowns and damage,
   ranged projectiles, death and cleanup with no orphaned Pixi objects.
5. **Original assets: .ART decoder and map pipeline** (parallel track) —
   decode the original tile atlas and `.MAP` files, export Tiled tilesets
   and maps, load real county maps with working pathfinding.
6. **Asset integration** — replace primitives with re-extracted original
   sprites and audio (via `howler.js`) without changing mechanics.

When picking up a ticket, work out which phase it belongs to, and avoid depending on capabilities from a later phase that
don't exist yet.
