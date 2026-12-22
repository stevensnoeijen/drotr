# Assets: where the game data comes from

The remake's art, maps, sounds, cinematics and the tables the rules need are decoded
from the original game CDs by `npm run assets` and committed under `public/assets/`
(the game is abandonware, and the same files were already public through the GitHub
Pages deploy), so building, testing and running the game needs no CD. This page
covers the CD folders, the pipeline and how to add to it. The formats themselves are
documented in [`ART_FORMAT.md`](./ART_FORMAT.md), [`MAP_FORMAT.md`](./MAP_FORMAT.md)
and [`EXE_FORMATS.md`](./EXE_FORMATS.md); how they were found in
[`REVERSE_ENGINEERING.md`](./REVERSE_ENGINEERING.md); the game's text in
[`STRINGS.md`](./STRINGS.md).

## The CD folders

The game (the disc image) and its manual can be downloaded from
[Old Games Download](https://oldgamesdownload.com/game/vlad-tepes-dracula-qt0/#game-downloads).

The CDs themselves live locally, outside version control, one folder per release at
the repository root. Copy the disc as it is (keep its own file-name casing; every
lookup ignores case); a folder may also be a symlink to a copy elsewhere. All
`.cd*` folders are gitignored.

| Folder        | Release                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `.cd-en/`     | primary disc, English (the default; `DROTR_CD_DIR` overrides it)              |
| `.cd/`        | older name for the English disc, used when there is no `.cd-en/`              |
| `.cd-<lang>/` | another language release, named by its ISO 639-1 code, e.g. `.cd-nl/` (Dutch) |

The releases differ in more than text (art with words in it, voices, some
cinematics). `.cd-en/CINEMA/` must hold all seven cinematics (`INTRO`, `STRONG`,
`TOWER`, `FLAG`, `HANG`, `END`, `LOGO`): some English releases ship only `INTRO.CIN`,
so copy the others in from a release that has them. The CD audio (music, tracks 2-8)
is on no data copy; rip it from a real disc and point `DROTR_MUSIC_DIR` at it
(files `track02`..`track08`).

## The pipeline: `scripts/assets/`

`npm run assets` (`scripts/assets/main.ts`, `build-assets.ts`) decodes every CD
present and replaces `public/assets/` as a whole. It needs ffmpeg for the cinematics
and music (`ffmpeg` on the PATH, or `DROTR_FFMPEG`). It writes:

| Output                                                 | From                                                                                        | Code                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------- | ------------------------- |
| `art.json`, `<sheet>-<n>.png`                          | every `ART/*.ART` (a PCX): lossless RGBA pages, the per-palette colour key made transparent | `pcx.ts`, `art.ts`        |
| `maps/*.map`                                           | `COUNTIES/*.MAP`, copied as they are; the game decodes them in the browser                  | `src/game/formats/map.ts` |
| `antqua.ttf`                                           | `ART/ANTQUA.TTF`, the font the EXE draws its text with                                      |                           |
| `audio/<dir>/<nn>.wav`                                 | `AUDIO/{BATTLE,COUNCIL,EXTRAS}/*.WG`, plain RIFF WAV                                        |                           |
| `gamedata.json`, `unit-sprites.json`, `sound-ids.json` | tables read out of the English `DRACULA.EXE`                                                | `exe/`                    |
| `menu-layout.json`                                     | the menu coordinates in each CD's own `DRACULA.EXE`                                         | `exe/menu-layout.ts`      |
| `intro.webm`, `cinema/*.webm`                          | the Smacker `.CIN` cinematics, converted with ffmpeg                                        | `ffmpeg.ts`               |
| `music/trackNN.ogg`, `music/tracks.json`               | ripped CD audio, if given                                                                   | `ffmpeg.ts`               |

The game's text is a separate step, `npm run strings`
(`scripts/extract-strings/`, see [`STRINGS.md`](./STRINGS.md)).

Environment variables: `DROTR_CD_DIR` (primary disc), `DROTR_FFMPEG` (ffmpeg binary),
`DROTR_MUSIC_DIR` (ripped tracks).

### Shared and localized outputs

Each output is compared across the CDs (`localized-outputs.ts`):

- the same bytes on every CD that has it, or only one CD has it: **shared**, written
  once under `shared/`, e.g. `public/assets/shared/maps/fagaras.map`;
- different on at least one CD: **localized**, written per language under the same
  relative path, e.g. `public/assets/en/menu-0.png` and `public/assets/nl/menu-0.png`.
  A release whose copy equals the English one gets none and uses the English copy.

One sound is taken from the English CD only: `audio/battle/29.wav`, the catapult's shot.
The Dutch dub put a voice line in that file, though its EXE still plays it for the shot
(`ENGLISH_ONLY_AUDIO` in `build-assets.ts`).

Art sheets are compared per PNG page, so a sheet only duplicates the pages that
differ. A file byte-identical to another file in the same folder of the same CD is a
copy artifact (the Dutch CD's `Tirgo(1).map` next to `Tirgo.map`) and is skipped;
the file without a `(n)` suffix (else the first by name) is kept, and the run lists
what it skipped. `public/assets/manifest.json` lists the localized paths and the
languages that have their own copy:

```json
{ "localized": { "menu-0.png": ["en", "nl"] } }
```

The game loads it first and resolves an asset as `<lang>/<path>`, then `en/<path>`,
then `shared/<path>` (`src/game/data/asset-manifest.ts`), in the language the player
picked. A run is deterministic (ffmpeg writes bit-exact output), so re-running it
without changes produces no diff; adding a CD only adds its localized files, unless
it differs from the others where they agreed so far. To update the assets: run
`npm run assets` with the CDs and ffmpeg, commit the result, open a PR.

### Reading the EXE

`scripts/assets/exe/` reads `DRACULA.EXE`: `pe.ts` maps virtual addresses to file
offsets, `x86.ts` reads literal initialisers, `strings.ts` finds strings, and
`gamedata.ts`, `unit-sprites.ts`, `sound-ids.ts` and `menu-layout.ts` turn those into
the JSON tables. Every table cites the function or address it came from;
[`EXE_FORMATS.md`](./EXE_FORMATS.md) says how sure each one is.

The extractors know the English build's addresses. Another edition is the same
program with its tables elsewhere, so `exe/build-map.ts` lines the two builds' code
up (absolute addresses and call targets masked out) and maps each English address the
code uses to the address the other build's code uses at the same spot. A new CD needs
no code change, only a run of `npm run assets`; if its code can't be lined up, the
run says which address has no counterpart.

The menu screens draw from `menu-layout.json` (`src/game/data/menu-layout.ts`): each
edition lays `MENU.ART` out its own way, and its own executable holds the
coordinates that go with it.

## Tests and the original data

Unit tests run without the CD (`pcx-fixture.ts` and `exe/pe-fixture.ts` build tiny
synthetic files). Tests that need the original CD files skip themselves when the CDs
are not there.

## Adding to the pipeline

- New decoded output belongs in `build-assets.ts`, with a unit test on synthetic
  input and a line in the table above.
- Read from the CD folders through `cd-folders.ts` (`findOnCds`), never from a fixed
  path, and say which release a file came from.
- If a fact is needed from the EXE, extract it in `exe/` and document the source
  address in `EXE_FORMATS.md`.
