# Vlad Tepes Dracula Web

[![Coverage Status](https://coveralls.io/repos/github/stevensnoeijen/vlad-tepes-dracula-web/badge.svg?branch=main)](https://coveralls.io/github/stevensnoeijen/vlad-tepes-dracula-web?branch=main)

Vlad Tepes Dracula Web is a browser remake of the 1997 strategy game "Vlad Tepes Dracula" (a.k.a. "Dracula: Reign of Terror").

The game is in development. It is built on React, PixiJS and `miniplex`
(Vite and TypeScript), and the work now is matching the original game: its
battle rules, campaign and screens, as recovered from `DRACULA.EXE`.

## Status

The game can be played from the intro through the campaign:

- the menus, options, saves (with an autosave the original did not have),
  help screens, credits and cinematics, in English or Dutch;
- the council, the weekly campaign turn: troops and their movements, training,
  armament upgrades, constructions, spies, events and the Sultan's attacks;
- real-time siege battles, defending and attacking, on the original maps with
  the original art, sound, siege equipment and siege AI, including formations,
  manoeuvres and control groups.

Added by the remake: the battle fills the window and zooms, touch controls,
screens that scale to phones, installing it as an app to play offline, and an
optional "Enhanced graphics" mode (beta).

The six phases of the engine rewrite are done. The work now is matching the
original game: battle fidelity first, then the campaign, then polish and the
details not yet recovered from `DRACULA.EXE`. Every known difference and gap
is listed in [docs/DIFFERENCES.md](docs/DIFFERENCES.md).

I do not own any of the rights of the original game!

Take a peek of the current state of the game [here](https://stevensnoeijen.github.io/vlad-tepes-dracula-web/).

# Requirements

- Node.js 24 (see `.nvmrc`) and npm

The game's art, maps, sounds, cinematics, music and data are decoded from
the original CDs and committed under `public/assets/`, so a clone has
everything it needs.

# QuickStart

```
npm ci
npm run dev
```

`npm run dev:test` is `npm run dev` with `VITE_TEST_SCENARIOS=true`: the Load
screen then has a "Test scenarios" entry (siege defence, siege offence, council)
that starts a set situation on Fagaras right away, and Load opens without
saves. A plain `npm run dev` and the production build do not have it (the
scenarios are not in the production bundle at all); PR previews do.

## Regenerating the assets (maintainers)

`npm run assets` rebuilds `public/assets/` from the original CDs. It needs:

- a `.cd-<lang>/` folder in the repository root for every CD, holding all
  of that CD's files, e.g. `.cd-en/` (the primary, English CD) and `.cd-nl/`
  (Dutch), with all seven cinematics in `CINEMA/`; `DRACULA_CD_DIR` points
  the English one elsewhere (an older `.cd/` folder is used when there is no
  `.cd-en/`);
- ffmpeg, for the cinematics and music: `ffmpeg` on the PATH, or
  `DRACULA_FFMPEG` set to an ffmpeg binary;
- optionally `DRACULA_MUSIC_DIR`: a folder with the CD audio tracks ripped as
  `track02`..`track08` (any format ffmpeg reads); without it the build
  writes no music.

Files that are the same on every CD are written once, under
`public/assets/shared/`; files that differ per language go under
`public/assets/<lang>/` and are listed in `public/assets/manifest.json` (see [docs/ASSETS.md](docs/ASSETS.md)). The
output is deterministic, so a re-run without changes leaves no diff. To
update the assets, run it, commit the result and open a PR.

Open a screen directly with `?screen=<name>` (`menu`, `council`, `credits`,
`options`, ...), and pick the language of the game's text with
`?lang=<code>` (`en`, `nl`).

The game's text is extracted from the CDs' `DRACULA.EXE` by `npm run strings`
into committed catalogs; see [docs/STRINGS.md](docs/STRINGS.md).

# Layout

- `src/engine/`: reusable parts without Dracula knowledge (grid and A*,
  fog of war, ECS world and system loop, unit systems, camera, pointer, touch
  and keyboard input, Pixi render layers, audio, art sheets, offline play).
- `src/game/`: the Dracula game (file formats, data from the EXE, campaign,
  battle rules as systems in `src/game/battle`, screens, test scenarios).
- `scripts/assets/`: the asset pipeline behind `npm run assets` (CD art, maps,
  audio and the tables read out of `DRACULA.EXE`; see [docs/ASSETS.md](docs/ASSETS.md)).
- `scripts/offline/`: the Vite plugin that builds the service worker.
- `scripts/extract-strings/`: the string extractor behind `npm run strings`;
  its output is `assets/strings/` and `src/game/i18n/`.
- `docs/`: the reverse-engineered formats and rules.
- `test/e2e/`: Playwright end-to-end specs.
- `test/perf/`: a frame-time measurement of a large battle.

# Docs

How the original game works and how the remake gets its data, all in `docs/`:

- [DIFFERENCES.md](docs/DIFFERENCES.md): where the remake differs from the original, on purpose or not yet matched;
- [BROWSER_KEYS.md](docs/BROWSER_KEYS.md): the game's keys that the browser also uses;
- [ASSETS.md](docs/ASSETS.md): the CD folders and the asset pipeline;
- [STRINGS.md](docs/STRINGS.md): the game's text, extracted per language;
- [REVERSE_ENGINEERING.md](docs/REVERSE_ENGINEERING.md): how facts are found and recorded;
- [EXE_FORMATS.md](docs/EXE_FORMATS.md): the index of everything recovered from `DRACULA.EXE`, with open questions;
- [ART_FORMAT.md](docs/ART_FORMAT.md), [MAP_FORMAT.md](docs/MAP_FORMAT.md): the `.ART` and `.MAP` formats;
- [CAMPAIGN_RULES.md](docs/CAMPAIGN_RULES.md), [EXE_BATTLE_ENGINE.md](docs/EXE_BATTLE_ENGINE.md), [PROJECTILES.md](docs/PROJECTILES.md): the campaign, battle and projectile rules.

# Test and build

- `npm test` runs the unit tests (Vitest; `npm run test-coverage` adds
  coverage). Tests that need the original CD files skip themselves when the
  CDs are not there.
- `npm run test:e2e` runs the Playwright end-to-end specs in `test/e2e/`, on a
  desktop and a phone viewport and against a production build. Install its
  browser once with `npx playwright install --only-shell chromium`.
- `npm run typecheck` and `npm run lint` check types and style
  (`npm run lint:fix` fixes what it can).
- `npm run build` makes the production build; `npm run preview` serves it. The
  build has a service worker (`src/engine/offline/`, built and given its file
  list by `scripts/offline/`) that keeps the whole game for playing offline
  and holds on to a version until the player reloads into the next. The dev
  server and builds with `VITE_TEST_SCENARIOS=true` (PR previews) have none.

Every pull request runs lint, typecheck, build and the unit tests, then the
end-to-end tests once those pass. A push to `main` deploys the game to GitHub
Pages, with the
[coverage report](https://stevensnoeijen.github.io/vlad-tepes-dracula-web/coverage/).

Add the `preview` label to a pull request (not dependabot's) to deploy a
preview to `https://<owner>.github.io/vlad-tepes-dracula-web/pr-preview/pr-<number>/` on the
`gh-pages` branch; new commits redeploy it, and removing the label or closing
the PR removes it. GitHub Pages must be set to serve the `gh-pages` branch.
