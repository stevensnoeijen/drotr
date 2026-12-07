# Asset audit findings

Notes from auditing the sprite/asset pipeline while reverse-engineering the
original game's map format (see `docs/MAP_FORMAT.md`).

## Findings

- `raw/sprites/units` has **199 GIF files with `.png` extensions** — the
  bytes are GIF-encoded but the filenames end in `.png`. Frame dimensions
  are also **inconsistent per unit**: different units' animation frames
  are cropped to different widths/heights rather than a single uniform
  frame size across the set. This directory is kept only as a temporary
  reference (see "Rebuilding committed assets from `.cd`" below) — the
  plan is to reconstruct sprites/tiles directly from `.cd` and remove
  `raw/sprites/units` once that pipeline exists.
- `public/assets/unit-spritesheet.png` is **TinyPNG-quantized to a
  256-colour palette**. This is a lossy compression step applied to keep
  the packed spritesheet small; it means the committed spritesheet is not
  a lossless copy of the source frames in `raw/sprites/units`.
- ~~`.cd/ART/BATTLE.png` is **truncated at tile index 1459**, while the
  county `.MAP` files reference tile indices up to **1471**.~~
  **Withdrawn — this was wrong.** Decoding `.cd/ART/BATTLE.ART` directly
  (see [`ART_FORMAT.md`](./ART_FORMAT.md)) shows nothing was ever lost.
  The atlas is a grid of **40x40** tiles, 16 columns wide — not 64x64/10
  columns — and on that grid the 640x9367 sheet holds **3744** complete
  tiles, so 1460–1471 are ordinary, fully present tiles. The apparent
  truncation was arithmetic from the wrong tile size: at 64px the last
  complete row lands at index 1459. `BATTLE.png` has the same dimensions
  as the source `.ART`, so that conversion was faithful; only its
  interpretation was wrong.
- `.cd/ART/BATTLE.png` is still not a good source to build from: it is
  8-bit palettised and carries the `(0, 251, 192)` teal colour key instead
  of alpha. `src/lib/art` now decodes the `.ART` losslessly and resolves
  that key to real alpha, so the `.png` is redundant.

## Rebuilding committed assets from `.cd`

The CDs themselves live locally, outside version control, in the
`.cd-<lang>/` folders below. What `npm run assets` decodes from them is
committed under `public/assets/` (the game is abandonware, and the same
files were already public through the GitHub Pages deploy), so building,
testing and running the game needs no CD.

### `public/assets/` and the manifest

`npm run assets` decodes every CD present (art sheets as PNG pages, maps,
sounds, the font, the cinematics as WebM, ripped music as Ogg and the data
from the English `DRACULA.EXE`) and compares each output across the CDs:

- the same bytes on every CD that has it, or only one CD has it (the
  English `DEMO.ART`): **shared**, written
  once under `shared/`, e.g. `public/assets/shared/maps/fagaras.map`;
- different on at least one CD: **localized**, written per language under
  the same relative path, e.g. `public/assets/en/menu-0.png` and
  `public/assets/nl/menu-0.png`. A release whose copy equals the English
  one gets none and uses the English copy.

Art sheets are compared per PNG page, so a sheet only duplicates the pages
that differ. A file that is byte-identical to another file in the same
folder of the same CD is a copy artifact (the Dutch CD's `Tirgo(1).map`
next to `Tirgo.map`) and is skipped; the file without a `(n)` suffix (else
the first by name) is kept, and the run lists what it skipped. `public/assets/manifest.json` lists the localized paths and
the languages that have their own copy:

```json
{ "localized": { "menu-0.png": ["en", "nl"] } }
```

The game loads it first and resolves an asset as `<lang>/<path>`, then
`en/<path>`, then `shared/<path>` (`src/game/data/asset-manifest.ts`), in
the language the player picked (see [`STRINGS.md`](./STRINGS.md)). Each run prints how many outputs are shared and which
are localized per language. A run replaces `public/assets/` as a whole and
is deterministic (ffmpeg writes bit-exact output), so re-running it without
changes produces no diff; adding a CD only adds its localized files, unless
it differs from the others where they agreed so far. To update the assets:
run `npm run assets` with the CDs and ffmpeg, commit the result, open a PR.

### The menu layout per language

Each edition lays `MENU.ART` out its own way (its labels are drawn into the
art, in other sizes), and its own `DRACULA.EXE` holds the coordinates that
go with it: the main menu's hover, pressed and disabled images, the menu
cursor, the Continue / New game / Cancel dialog, and the Options and
Load/Save panels with their buttons and slider. `npm run assets` reads them
from every CD's executable into `menu-layout.json`
(`scripts/assets/exe/menu-layout.ts`), localized like any other output, and
the menu screens draw from it (`src/game/data/menu-layout.ts`).

The extractors know the English build's addresses. Another edition is the
same program with its tables elsewhere, so `scripts/assets/exe/build-map.ts`
lines the two builds' code up (absolute addresses and call targets masked
out) and maps each English address the code uses to the address the other
build's code uses at the same spot. A new CD needs no code change, only a
run of `npm run assets`; if its code can't be lined up, the run says which
address has no counterpart.

### Language releases

The game shipped in several languages, and the releases differ in more than
text (art with words in it, voices, some cinematics). Each release lives in
its own folder at the repo root:

| Folder | Release |
| --- | --- |
| `.cd-en/` | primary disc, English (the default everywhere; `DROTR_CD_DIR` overrides it) |
| `.cd/` | older name for the English disc, used when there is no `.cd-en/` |
| `.cd-<lang>/` | another language release, named by its ISO 639-1 code, e.g. `.cd-nl/` (Dutch) |

Each folder holds all of that CD's files, as they are on the disc (keep
its own file-name casing); it may also be a symlink to a copy elsewhere.
`.cd-en/CINEMA/` must hold all seven cinematics (`INTRO`, `STRONG`,
`TOWER`, `FLAG`, `HANG`, `END`, `LOGO`): some English releases ship only
`INTRO.CIN`, so copy the others in from a release that has them.
Both patterns are gitignored. The CD audio (music, tracks 2-8) is not part
of any data copy; it has to be ripped from a real disc and passed with
`DROTR_MUSIC_DIR` (files `track02`..`track08`). ffmpeg converts the
cinematics and music: `ffmpeg` on the PATH, or `DROTR_FFMPEG`.

**Policy:** any asset-build tooling written going forward (sprite
extraction, tile-atlas conversion, spritesheet packing) must read from
`.cd/` directly, not from `raw/`. `raw/` is a legacy, reference-only copy
kept temporarily during the transition — see [raw/README.md](../raw/README.md)
— and is expected to be trimmed/removed incrementally as `.cd`-based
generation replaces the parts it covers.

`raw/sprites/units/*.png` is a **temporary, reference-only** copy of
per-unit animation frames extracted from the original game's sprite data.
It predates the current asset plan and is kept around for now only so its
contents can be cross-checked while reconstructing tiles/sprites directly
from `.cd`. It is not the source of truth going forward and is intended to
be **removed once the `.cd`-based reconstruction pipeline replaces it** —
new tooling should read from `.cd` directly rather than from `raw/`.

- `public/assets/unit-spritesheet.png` (+ `.json`) — the packed spritesheet
  currently built from `raw/sprites/units`, quantized via TinyPNG (see
  finding above). Once the `.cd`-based pipeline exists, this should be
  regenerated straight from `.cd` instead.
- `.cd/ART/BATTLE.png` — a PNG conversion of `.cd/ART/BATTLE.ART` (a PCX),
  used only as a local reference while reverse-engineering the `.MAP`
  format; it is not committed or repacked into `public/assets`. Superseded
  by `src/lib/art`, which decodes the `.ART` directly and losslessly; new
  tooling should read the `.ART` rather than this conversion.

**Current state of the tooling:** as of this audit, there is **no working
script in this repository that regenerates sprites or the spritesheet from
`.cd`** (nor, going forward, is `raw/sprites/units` meant to be that
source). The repo previously had a `gulp`-based pipeline that packed
`raw/sprites/units` into the spritesheet — `README.md`'s "Pack" section
still documents it (`npm run pack` / `npx gulp pack-sprites` / `npx gulp
pack-sounds`, configured via `gulpfile.js` and a `TINIFY_KEY` in
`.gulp.env`) — but the toolchain replacement in `f1f3ce24` ("replace build
toolchain with vite 8, ts 5.9, react 19, vitest 4") removed `gulpfile.js`
and the `gulp` dependency without replacing the pack step; there's no
`pack` script in `package.json`'s `scripts` and no `gulpfile.js` in the
repo today. `README.md`'s "Pack" section is stale, and in any case
described a `raw/`-based pipeline that the new `.cd`-based approach is
meant to supersede rather than restore.

Maps, unlike sprites, are now built from `.cd` directly:

- `npm run export:terrain-tileset` decodes `ART/BATTLE.ART` into the
  committed `public/maps/terrain.tsx` and `terrain.png` (see
  [`ART_FORMAT.md`](./ART_FORMAT.md)).
- `npm run convert:map -- <COUNTY>` converts a county's
  `COUNTIES/<NAME>.MAP` into a Tiled map, `public/maps/<name>.tmj`, drawn
  with that tileset (see "Converting to Tiled" in
  [`MAP_FORMAT.md`](./MAP_FORMAT.md)). All of
  `public/maps/fagaras.tmj`, `public/maps/sibiu.tmj`,
  `public/maps/brasov.tmj`, `public/maps/rasova.tmj`,
  `public/maps/pitesti.tmj`, `public/maps/hirsova.tmj`,
  `public/maps/snagov.tmj`, `public/maps/braila.tmj`,
  `public/maps/giurgiu.tmj`, `public/maps/tirgo.tmj`,
  `public/maps/cuerta.tmj` and `public/maps/ostrov.tmj` (the 12
  counties) are converted and committed; `npm run convert:maps`
  re-converts all 12 at once, keeping any hand-placed spawn points. `npm run convert:map -- BUILDING` converts
  `BUILDING.MAP` as-is into `public/maps/buildings.tmj` (committed); its
  buildings aren't yet cut out as individual prefabs.

One remaining script operates only on the already-packed spritesheet, not
on `.cd` or `raw/`:

- `scripts/add-animations-to-unit-spritesheet.ts` — post-processes an
  already-generated `public/assets/unit-spritesheet.json` to group numbered
  frame keys into named animations; it assumes the spritesheet JSON already
  exists and doesn't touch `raw/` or `.cd/`.

(`scripts/generate-animation-models.ts`, which generated
`public/assets/animation-models.json` from the old stack's
`src/game/types`, was removed once those types no longer existed; nothing
in `src` reads that JSON.)

So a future contributor with access to the original `.cd` data who needs to
regenerate `public/assets/unit-spritesheet.png` should build a new
extraction/packing step that reads directly from `.cd` — not restore the
old `gulp`/`raw/sprites/units` pipeline (history around commits
`ab7067c6`/`17c3acce`/`78f5df2d` shows how the old one worked, for
reference, but it's not the target design). Once that new pipeline exists
and is verified, `raw/sprites/units` can be deleted.

## Unit spritesheets

`npm run pack:sprites` (`scripts/unit-sprites/`) cuts unit frames out of
`ART/BATTLE.ART` and packs every unit that has a frame map into **one
shared**, lossless, straight-RGBA Pixi v8 atlas: `public/assets/units.png`
and `public/assets/units.json` (`UNIT_ATLAS_PATH`), with `animations` keyed
by `AnimationKey`. Animation keys already start with the unit type
(`swordsmen.red.move.n`), so units can't collide in the shared map and need
no extra prefix. Each unit's manifest is written to
`public/assets/units/<unit>.json` and points at the atlas through its
`atlas` field. The script takes no arguments: it always regenerates the
whole atlas and every manifest, deterministically. So far only `swordsmen`
is migrated; the other units still use `public/assets/unit-spritesheet.*`.

### In the game

The game renders every unit type listed in `SPRITE_UNIT_TYPES`
(`src/game/render/sprites/unit-sprites.ts`; only `swordsmen` for now) as an
animated sprite from the shared atlas, on every map and in every scenario.
Every other unit type, and fired projectiles, keep their primitive shape.
That list is the only switch: there is no URL or debug toggle and no
fallback to the shape. To move a unit over, add its frame map, run
`npm run pack:sprites`, and add its type to `SPRITE_UNIT_TYPES`.

- **Loading.** `GameCanvas` loads the atlas and each sprite unit's manifest
  on every game start, before the scenario spawns anything
  (`loadUnitSprites`, `src/game/render/sprites/load-unit-sprites.ts`). It
  checks that every team × action × direction a manifest declares has an
  atlas animation with exactly `frames` frames. Any failure (network error,
  non-OK response, invalid manifest, missing or short animation) is fatal:
  the page shows "Can't load this game" with the reason, and nothing spawns.
- **Drawing.** `RenderSystem` gives each sprite unit one `AnimatedSprite`,
  anchored per its manifest and never rotated. The animation key derived
  from the unit's ECS state (`animationKeyOf`) picks which team, action and
  direction plays. Textures are swapped on the same sprite only when that
  key changes, or when a new attack swing restarts the attack.
  Non-looping animations stop on their last frame, so a corpse holds its
  final `dead` frame. Playback runs on Pixi's ticker, in real time, at the
  manifest's `fps` (`animationSpeed`, shared with `#/unit-preview`).
- **Scale.** Frames are fitted to the unit's footprint box: the uniform
  scale is `2 * overlayExtent / max(frameSize)`, e.g. 0.5 for a one-cell
  unit on the 32 px-tile `test` map and 0.625 on a 40 px-tile county map.
  Figures therefore come out smaller than in the original game; that's
  intended.
- **Unchanged.** Selection marks, the health bar, z-order (dead behind
  alive) and hit-testing (which uses `renderable.size`) work exactly as for
  shape units. A sprite unit has no facing mark or death cross; its
  animation shows both.
- **Texture lifetime.** The atlas textures belong to Pixi's `Assets` cache
  and are shared, so they survive `GameCanvas` remounts. Sprite views are
  destroyed with `{ children: true }` only, never their textures.

Unit frames are not on the atlas's 40 px tile grid, nor on any uniform
grid, so each unit has a committed **frame map**
(`scripts/unit-sprites/frame-maps/<unit>.ts`): the measured atlas rect of
every team × action × direction × frame, in playback order. Frames are
copied untrimmed, so all frames of an animation share one size and pivot;
the teal key becomes alpha and nothing else is changed. `idle` has no
frames of its own and reuses one explicitly chosen move frame per team and
direction.

`#/game?case=unit-sprites&unit=<unit>` is a contact sheet of a packed unit:
every team × action × direction at one scale with a live preview;
`&compare=1` shows the old palette sheet's frames underneath.

`#/unit-preview` (linked from the home page under "Developer tools") plays one animation of the shared atlas
through Pixi at the manifest's fps and anchor, as the game will, with the
frame bounds (magenta) and anchor (cyan) drawn on top so jitter shows. It
lists every unit that has animations in the atlas, so a newly packed unit
appears without code changes, and offers only the teams and actions its
manifest declares, all 8 directions, a loop toggle (off: play once and hold
the last frame), play/pause and frame stepping, with the current frame
index and name. The selection can be preset in the URL, e.g.
`#/unit-preview?unit=swordsmen&team=red&action=attack&direction=se&loop=0`.

The swordsmen map was bootstrapped by template-matching
`raw/sprites/units` against the decoded atlas (every frame matched exactly
one position), then normalised to atlas column order, which fixed the
dump's ordering errors (swapped, reversed and rotated frame runs, and a
blue idle that pointed at a death frame).

## Unit sprite contract

Unit sprites are described by a typed contract shared by the sprite pipeline
and the runtime renderer; the manifest path is derived from the unit type, so
`UnitDefinition` carries no asset reference.

- Animation keys (`src/game/render/sprites/animation-key.ts`):
  `<unit>.<team|neutral>.<action>.<direction>`, e.g. `swordsmen.red.move.nw`;
  frames append a 1-based index, e.g. `swordsmen.red.move.nw_01`. Actions are
  `idle | move | attack | dead`; directions are compass abbreviations
  `n ne e se s sw w nw`.
- Manifest (`src/game/render/sprites/unit-manifest.ts`) at
  `public/assets/units/<unit>.json`, with an optional `atlas` path to the
  shared sheet (`UNIT_ATLAS_PATH`, `/assets/units.json`): `frameSize`, `anchor`, `teams`, and
  `actions`, each action having `frames` (per direction), `fps`, `loop`, and
  optionally `hitFrame` (attack only, 0-based, must be `< frames`) or
  `holdLast`. Actions a unit has no frames for may be omitted; single-frame
  actions are valid. `dead` is the dying animation itself — it must not
  loop, and normally sets `holdLast` to stay on the corpse frame. Check manifests with `validateUnitManifest`.

This supersedes `public/assets/animation-models.json`.
