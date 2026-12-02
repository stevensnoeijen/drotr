# Dracula: Reign of Terror Remake

[![Coverage Status](https://coveralls.io/repos/github/stevensnoeijen/drotr/badge.svg?branch=main)](https://coveralls.io/github/stevensnoeijen/drotr?branch=main)

Dracula: Reign of Terror Remake is a remake of "Dracula: Reign of Terror" (a.k.a. Vlad Tepes Dracula) strategy game from 1997.

This game is in development, but not every actively.

I do not own any of the rights of the original game!

Take a peek of the current state of the game [here](https://stevensnoeijen.github.io/drotr/).

# Requirements

- node
- a copy of the original game CD (see [docs/ASSETS.md](docs/ASSETS.md)):
  the game's art, maps, sounds and data are decoded from it and are never
  committed
- optionally ffmpeg, for the cinematics and music

# QuickStart

```
npm install
npm run assets
npm run dev
```

`npm run dev:test` is `npm run dev` with `VITE_TEST_SCENARIOS=true`: the Load
screen then has a "Test scenarios" entry (siege defence, siege offence, council)
that starts a set situation on Fagaras right away, and Load opens without
saves. A plain `npm run dev` and the production build do not have it (the
scenarios are not in the production bundle at all); PR previews do.

`npm run assets` decodes the CD into `public/assets/` (gitignored). It reads:

- `DROTR_CD_DIR`: the primary (English) CD, default `.cd-en/` (or `.cd/`
  when there is no `.cd-en/`); files only
  another release has (the Dutch CD's extra cinematics) are taken from the
  `.cd-<lang>/` folders in the repository root;
- `DROTR_FFMPEG`: the ffmpeg binary to convert the cinematics and music
  with (default: `ffmpeg` on the PATH); without it they are skipped;
- `DROTR_MUSIC_DIR`: CD audio tracks ripped as `track02`..`track08`.

## Getting the CD files

The CDs live as zips in a release of the private repo
`stevensnoeijen/vlad-tepes-dracula-cd` (tag in `.cd-release`): `cd-en.zip`,
`cd-nl.zip`, and `videos.zip` with the cinematics already converted to WebM
(`intro.webm` and `cinema/*.webm`), because converting them with ffmpeg is
slow. If you have access and are logged in with `gh`, `npm run assets:fetch`
downloads and unzips them into `.cd-en/`, `.cd-nl/` and `public/assets/`
(`DROTR_CD_DIR` moves `.cd-en/`); `npm run assets` then skips ffmpeg for the
videos that are already there.

CI, the Pages deploy and the PR previews do the same with the `CD_TOKEN`
Actions secret (a read-only fine-grained token for that repo), through
`.github/actions/cd-assets`, and cache the files per tag. Without the secret
the workflow fails; dependabot PRs need the same token as a Dependabot secret
(Settings → Secrets → Dependabot), and fork PRs cannot get it. To use a
new release, change the tag in `.cd-release`. To refresh `videos.zip`, run
`npm run assets` locally with ffmpeg, zip `intro.webm` and `cinema/*.webm`
from `public/assets/`, and upload it to a new release with the disc zips.

Open a screen directly with `?screen=<name>` (`menu`, `council`, `credits`,
`options`, ...).

# Layout

- `src/engine/`: reusable parts without Dracula knowledge (grid and A*,
  fog of war, ECS world and system loop, unit systems, camera, pointer and
  keyboard input, Pixi render layers, audio, art sheets).
- `src/game/`: the Dracula game (file formats, data from the EXE, campaign,
  battle rules as systems in `src/game/battle`, screens).
- `scripts/assets/`: the asset pipeline behind `npm run assets`.

# Test

`npm test` runs the unit tests. Tests that need the original game data
skip themselves when the CD is not there.

All tests are automatically run on every pull request.

Add the `preview` label to a pull request (not dependabot's) to deploy a
preview to `https://<owner>.github.io/drotr/pr-preview/pr-<number>/` on the
`gh-pages` branch; new commits redeploy it, and removing the label or closing
the PR removes it. GitHub Pages must be set to serve the `gh-pages` branch.
