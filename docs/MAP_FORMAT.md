# `.MAP` file format (reverse-engineered)

Notes from reverse-engineering `COUNTIES/*.MAP` against the tile atlas in
`ART/BATTLE.ART`, decoded by `scripts/assets/art.ts` (see
[`ART_FORMAT.md`](./ART_FORMAT.md)). The county files are parsed by
`src/game/formats/map.ts`.

> "Converting to Tiled" and the `src/lib/*` and `scripts/county-map` parsers named
> further down belong to a retired pipeline: the engine now reads the `.MAP` files
> directly (`npm run assets` copies them to `public/assets/maps/`) and no longer
> uses Tiled. The format facts in those sections still hold. Other recovered facts
> are indexed in [`EXE_FORMATS.md`](./EXE_FORMATS.md).

Confirmed against **all 12 county files** (`BRAILA`, `BRASOV`, `CUERTA`,
`FAGARAS`, `GIURGIU`, `HIRSOVA`, `OSTROV`, `PITESTI`, `RASOVA`, `SIBIU`,
`SNAGOV`, `TIRGO`) — identical layout and byte size (327,680) in every one.
Per-file measurements:

| file    | secA nonzero lo | secA max lo | secB hi distinct |
| ------- | --------------- | ----------- | ---------------- |
| BRAILA  | 16378/16384     | 1471        | 0, 4, 256        |
| BRASOV  | 16163/16384     | 1423        | 0, 4             |
| CUERTA  | 16233/16384     | 1471        | 0, 4, 256        |
| FAGARAS | 16169/16384     | 1471        | 0, 4, 256        |
| GIURGIU | 15412/16384     | 1471        | 0, 4, 256        |
| HIRSOVA | 15406/16384     | 1471        | 0, 4             |
| OSTROV  | 16134/16384     | 1387        | 0, 4             |
| PITESTI | 16179/16384     | 1471        | 0, 4             |
| RASOVA  | 15279/16384     | 1471        | 0, 4             |
| SIBIU   | 16080/16384     | 1471        | 0, 4             |
| SNAGOV  | 16359/16384     | 1423        | 0, 4             |
| TIRGO   | 16215/16384     | 1471        | 0, 4, 256        |

Section A `hi` is `0` in every single one of these 12 files, and Section B
`lo` is all-zero in every one — both invariants hold with no exceptions.
`BUILDING.MAP` doesn't follow this layout at all (see its own section
below) — it is **not** just three more county maps.

## Tile atlas — `ART/BATTLE.ART`

> **Corrected.** An earlier pass of this doc read the atlas as **64×64
> tiles, 10 columns** and concluded it was truncated at index 1459. That
> was wrong, and several conclusions below depended on it — see
> [`ART_FORMAT.md`](./ART_FORMAT.md) for the measurements. The tile size
> and the affected conclusions have been corrected in place.

- 640 × 9367 px, 8-bit palette, decoded straight from the `.ART` (a PCX)
  by `src/lib/art`. The `.png` conversion is redundant.
- Built from **40×40 px tiles**, **16 columns wide**, packed row-major into
  a single flat index:

  ```
  tile_index = row * 16 + col
  row = y / 40
  col = x / 40
  x0,y0 = col*40, row*40  (tile occupies [x0,y0]..[x0+40,y0+40))
  ```

- The sheet holds **3744 complete tiles** (234 whole rows, plus a 7px
  remainder that carries no tile).
- Observed `tile_index` range in the county maps: 0–1471 — well inside the
  sheet. **Index 0 is not a blank/"no tile" sentinel**: it is an ordinary,
  fully opaque pale stone-and-gravel ground tile (25 distinct colours), and
  tiles 0–7 are a run of stone/gravel ground variants. Skipping cells whose
  `lo` is 0 punches holes through cliff plateaus and riverbanks; drawing
  them fills those areas in seamlessly.
- The atlas is **not** just terrain: one contiguous sheet holds terrain and
  wall tiles, sprite frames on a `(0, 251, 192)` teal color-key
  background, units, decorative objects, a bitmap font and UI furniture,
  all sharing the same index space. 1576 of the 3744 tiles are fully
  opaque; the first tile containing any transparency is index 205.
- Verified by decoding real map indices and cropping the corresponding
  atlas tile: indices 1437–1439, 1453–1455 and 1469–1471 form a single
  coherent 3×3 rocky-shoreline object (three horizontal runs of three,
  stacked), and the same object appears as a 3×3 block in the map grid.

## `COUNTIES/<NAME>.MAP` — 327,680 bytes, always

Every cell in the file, in both sections below, is a **4-byte little-endian
record** = two `u16` fields:

```
u16 lo  (bytes 0-1)  — tile index into the BATTLE.ART atlas (see above)
u16 hi  (bytes 2-3)  — flags / secondary layer value
```

### Section A — offset `0x00000`, 65,536 bytes = 128×128 grid

- 128 cells per axis, stored column-major: `offset = (x*128 + y) * 4`
  (see the orientation note below).
- `lo` = tile_index as decoded above. Every value is a real tile, index 0
  included — there is no "empty cell" encoding, and all 16,384 cells carry
  ground.
- `hi` = always 0 in this section (county files only — `BUILDING.MAP`'s
  flag grids, laid out the same way, carry flags there; see below).
- Row width of 128 was derived empirically (not assumed): computed
  average `|value[i] - value[i+W]|` for every integer divisor `W` of the
  cell count and took the minimum — `W=128` came out far ahead of any
  other divisor, and rendering the grid at that width produces a
  visually coherent map (vs. noise at other widths).

**Section A is the full ground layer.** Composited with the real atlas art
on the corrected 40×40/16-column grid, it renders as continuous, coherent
terrain — grass, rock, roads, a winding river with rocky shorelines.

Measured across **all 12 county files**, not just one: of every non-zero
`lo` in every county, **100% reference fully opaque atlas tiles** (see the
per-file non-zero counts in the table at the top; e.g. all 16,215 of
`TIRGO`'s, all 15,279 of `RASOVA`'s). Not a single cell in any county
references a tile carrying a transparent pixel. Counting index 0 as the
real ground tile it is, coverage is **16,384/16,384 cells in every
county** — the layer has no holes at all.

> An earlier pass claimed the opposite — that only 3.5% of cells hit opaque
> terrain, that Section A was "a sparse object/decoration overlay", and
> that the real ground graphic lived somewhere else entirely. All three
> followed from reading the atlas on the wrong 64×64 grid, which made most
> cells land on the wrong (transparent) part of the sheet. There is no
> missing background to find.

**Cell order is column-major.** `offset = (x*128 + y) * 4`, i.e. a flat
index `i` is at `x = i / 128`, `y = i % 128` — horizontally adjacent cells
are 128 records apart, vertically adjacent cells 1 apart. The 128×128 grid
is square, so the autocorrelation that established the row width could not
distinguish the two orientations; the atlas settles it. The 3×3 shoreline
object above occupies three _horizontally_ adjacent atlas tiles per run
(1437,1438,1439), and those three land 128 records apart in the map, which
only works if 128 is the x stride.

### Section B — offset `0x10000`, 262,144 bytes = 256×256 grid

- Exactly 2× Section A's resolution per axis (2 sub-samples per terrain
  tile), 256 cells per axis: `offset = 0x10000 + (x*256 + y) * 4`.
- **Column-major, same as Section A — confirmed, not presumed.** Section B
  carries no tile indices, so the trick that pinned Section A doesn't
  apply; instead, score each orientation by how well the mask is predicted
  by the Section A tile beneath it, via the conditional entropy
  `H(blocked | tile_index)`. If the orientations agree, a given terrain
  tile is consistently blocked or consistently open and the entropy
  collapses. Same-order scores **0.03–0.14 bits** across the counties
  versus **0.47–0.84 bits** transposed — an order of magnitude, and
  same-order wins in **12 of 12** counties.
- `lo` = always 0 in every county file checked.
- `hi` = the real payload, values seen across county files: `0`, `4`, and
  rarely `256` (0–209 cells depending on the county; see below).

**`hi` is a collision mask, not elevation.** The earlier reading of it as a
"topographic contour map" was a description of what the rendered mask looks
like, not of what it means. Two measurements settle it:

- The near-zero conditional entropy above means blocking is essentially a
  **function of the terrain tile**: a tile index is either always blocked
  or always open, rather than varying with height or position. (That test
  scores `hi != 0` as blocked, i.e. it treats `4` and `256` alike; the
  next section shows why that lumping is safe.)
- Cross-referencing the always-blocked tile indices against the atlas art,
  they are trees/forest, boulders, a cave mouth and water; the always-open
  ones are plain stone, gravel and grass ground. On `TIRGO`, 22.7% of
  subcells are blocked, and the blocked region traces exactly the river,
  the cliff ridges and the tree clusters visible in the Section A render.

So bit 2 (`4`) means **impassable**. This is the pathfinding/collision
grid, at 2× tile resolution — which is what phase 3's A* wants. Note the
scope of that claim: it is a _unit-movement_ mask, and it is the only
terrain distinction the county files make. It says nothing about where
buildings may be placed — see "Buildable locations: not encoded in the
county files" below.

### `256` is not a third terrain class

Bit 8 is worth pinning down, because a third state in this field is the
obvious place a "buildable vs merely walkable" distinction would live. It
isn't one. Measured across all 12 counties:

- It is **absent from 7 of the 12 counties entirely** (`BRASOV`, `HIRSOVA`,
  `OSTROV`, `PITESTI`, `RASOVA`, `SIBIU`, `SNAGOV` have none at all), and
  where it does occur the counts are tiny and uneven — 12 cells in
  `BRAILA`, 22 in `TIRGO`, 59 in `FAGARAS`, 136 in `GIURGIU`, 209 in
  `CUERTA`. A terrain classification that a map needs in order to be
  playable could not be missing from half the maps.
- It only ever sits on **seven** distinct tile indices — 702, 718, 784,
  1302, 1303, 1318 and 1319 — and six of those are **water** (mean colour
  around `rgb(101,107,140)`); the seventh, 784, is stone.
- Those same tiles carry plain `4` almost everywhere else: tile 702 appears
  as `4` 9,986 times against `256` 148 times, tile 718 as `4` 9,870 times
  against `256` 168.

So `256` is a **rare modifier on cells that are already blocked**, nearly
always water — not a distinct passability or buildability class. Treating
`hi != 0` as "blocked" is therefore safe, which is what the orientation
test above relies on.

Splitting the `256` subcells by the tile beneath them, every single one
falls into exactly one of two shapes, with no exceptions in any county:

| county  | whole water tiles (all 4 subcells `256`) | tile-784 subcells |
| ------- | ---------------------------------------- | ----------------- |
| BRAILA  | 3 (2 clusters)                           | 0                 |
| CUERTA  | 52 (4 clusters)                          | 1                 |
| FAGARAS | 8 (1 cluster)                            | 27                |
| GIURGIU | 34 (9 clusters)                          | 0                 |
| TIRGO   | 0                                        | 22                |

- **On water** (tiles 702, 718, 1302, 1303, 1318, 1319) the bit covers all
  four subcells of a tile, replacing `4` rather than adding to it. The
  tiles form irregular blobs out in open water. They don't span a river
  bank to bank, and most don't reach a shore. `FAGARAS`'s is a 2×4-tile
  strip running _along_ its river at the top map edge.
- **On tile 784**, a cliff-ridge tile, the bit replaces `0` on the tile's
  **top-left subcell only** (`256, 4, 0, 4` against the usual
  `0, 4, 0, 4`). It marks some but not all 784 tiles (27 of 48 in
  `FAGARAS`), and together they trace the western rim of the cliff
  ridges, every 3 tiles, in a lattice. That's dozens per map, and they
  follow the geology.

Neither shape looks like a building site: they come as blobs or as rows
along a ridge, not as a handful of discrete plots. What the bit actually
marks is still unresolved. A shallow/deep water distinction, or a climbable
cliff edge, both fit better than anything to do with buildings.

Remaining detail on the field:

- `4` and `256` are both powers of two (bit 2 and bit 8). `BUILDING.MAP`'s
  flag grids (below) additionally show `8, 12, 16, 32, 64, 128`,
  including `12 = 4|8` — i.e. this is a **bitmask of terrain/feature
  flags**, not an enum. Those extra bits appear **only** in `BUILDING.MAP`
  and never in a county file.
- Row width of 256 was derived the same way as Section A (autocorrelation
  minimum over divisors of 65,536).

`0x10000 (Section A) + 0x40000 (Section B) = 0x50000 = 327,680` — accounts
for the entire file, no leftover/unknown bytes.

### Buildable locations: not encoded in the county files

A dedicated search looked for per-map coordinates marking where buildings
(bridge, tower, castle, …) can be built. The expected signature was a
**handful of discrete spots per county, present in every county**, and
since the two sections already cover every byte of the file, any such
marker would have to sit inside one of them. Every place it could hide was
checked against all 12 counties. **None of them holds it.**

| candidate                             | verdict         | evidence                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Section A `hi`                        | empty           | all-zero in all 12 counties                                                                                                                                                                                                                                                                                                  |
| Section B `lo`                        | empty           | all-zero in all 12 counties                                                                                                                                                                                                                                                                                                  |
| Section B `hi` bit 8 (`256`)          | not build spots | absent from 7 of 12 counties. Where present it's water blobs or a cliff-rim lattice, dozens of subcells rather than a few plots (see "`256` is not a third terrain class")                                                                                                                                                   |
| Section B `hi` bit 2 (`4`) deviations | not build spots | Section B is nearly a function of the tile beneath it. The cells that break from their tile's usual 2×2 pattern are one-subcell nudges along cliff and shore edges, plus a few isolated unblocked holes in open water that no unit could reach. There are 6–707 per county, scattered (2–240 clusters), with no shared shape |
| a marker tile index in Section A      | not build spots | the only tile in all 12 counties at a few-per-map count is **701**, a signpost on a cairn, and it only ever sits on the map border. See "Map-edge signposts" below                                                                                                                                                           |
| building art stamped into Section A   | none present    | `BUILDING.MAP`'s three tile grids (interior, damaged and ruined) use 922 distinct tiles. 856 of them — every roof, tower and wall — appear in **no** county. The other 66 are plain terrain (gravel, grass, water, shoreline, one tree), used for the ground around the compounds                                            |
| a third section / trailing bytes      | none            | Sections A + B are exactly 327,680 bytes                                                                                                                                                                                                                                                                                     |

**Conclusion (high confidence for the negative):** county `.MAP` files do
not record buildable locations or building-type constraints. The natural
hypotheses — bits in Section B's `hi`, or marker tiles in Section A — were
tested directly and don't hold. A cell is walkable or blocked, and
that's all a county file says about it.

The build spots live in the game executable instead. `DRACULA.EXE` is on
the full CD, and it carries a per-county site table. See "Building sites:
extracting them from `DRACULA.EXE`" below. (An earlier revision of this
section decided to author build spots by hand because the executable was
not available. That decision is superseded.)

The evidence was gathered across all 12 counties.

### Map-edge signposts (tile 701)

This turned up during the buildable-location search. It isn't a build spot,
but it is the only per-map _marker-like_ feature a county file carries.
Tile 701 is a wooden signpost on a stone cairn over grass. It appears in
**every** county, 1–6 times, and **every** occurrence sits on the map
border (x or y is 0 or 127). It's always set in open grass, and its
Section B pattern (`4, 4, 0, 0`: top half blocked) is the same everywhere.

| county  | signposts (x, y)                                   |
| ------- | -------------------------------------------------- |
| BRAILA  | (0,39) (0,120)                                     |
| BRASOV  | (127,44) (0,69) (42,127) (84,127)                  |
| CUERTA  | (17,0) (123,0)                                     |
| FAGARAS | (0,28) (127,43) (87,127)                           |
| GIURGIU | (72,0) (121,0)                                     |
| HIRSOVA | (31,0) (0,78)                                      |
| OSTROV  | (46,0) (0,19)                                      |
| PITESTI | (77,0) (0,2) (124,127)                             |
| RASOVA  | (47,0) (0,8)                                       |
| SIBIU   | (20,127)                                           |
| SNAGOV  | (28,0) (127,19) (127,60) (0,62) (127,107) (27,127) |
| TIRGO   | (50,0) (0,45) (127,73) (71,127)                    |

The likeliest reading is that they mark where the county borders a
neighbour: an entry or exit point for armies arriving from the strategic
map. (Their surroundings are plain grass, tiles 1382–1387, not road.) That's an inference from where they sit and what they look
like. No game logic confirms it.

The converter turns each one into a generated `edge-N` spawn point in the
Tiled output's `spawns` layer (see "Converting to Tiled" below), so these
are the natural spawn points for armies entering a county.

## Building sites: extracting them from `DRACULA.EXE`

Where a bridge, tower or castle can be built in each county is hard-coded
in the game executable, `DRACULA.EXE` (PE32, 611,328 bytes on the English
CD). It isn't in any `.MAP` file. The tables are statically initialised
data in the `.data` section. Nothing is compressed or encrypted.

### Addresses

All addresses below are virtual addresses (VA) in the English build.
`.data` starts at VA `0x46a000` and file offset `0x68c00`, so:

```
file_offset = va - 0x46a000 + 0x68c00
```

Read the section table (`objdump -h DRACULA.EXE`) instead of trusting
these constants. A different language edition or patch level is a
different build and can move them. The code that reads the tables is a
more stable anchor. The building-object initialiser (English build at
`0x40f1b0`) contains all of them:

```
mov bl, [esi + 0x4710e0]      ; site x
mov bl, [esi + 0x47fd20]      ; site y
mov bl, [esi + eax*2 + 0x46b1a0]  ; prefab rect x0   (eax*2 = type*42)
...                 0x46b248  ; prefab rect y0
...                 0x46b2f0  ; prefab rect x1
...                 0x46b398  ; prefab rect y1
```

and the site-count table (`0x470900`) is read next to them in the
council-map code (e.g. `0x4258ee`).

### Site tables

| VA         | file offset (EN) | layout              | content                                        |
| ---------- | ---------------- | ------------------- | ---------------------------------------------- |
| `0x470900` | `0x6f500`        | `u8[12][4][42]`     | number of sites `n` for `(county, type, slot)` |
| `0x4710e0` | `0x6fce0`        | `u8[12][4][42][30]` | site x, entries `0..n-1` used                  |
| `0x47fd20` | `0x7e920`        | `u8[12][4][42][30]` | site y, entries `0..n-1` used                  |

The index into the x/y tables is `k + 30 * (slot + 42 * (type + 4 * county))`.
In every county, the site count always equals the number of non-zero
entries in that slot.

- **county**: `0..11` is **alphabetical `.MAP` file order**: `BRAILA`,
  `BRASOV`, `CUERTA`, `FAGARAS`, `GIURGIU`, `HIRSOVA`, `OSTROV`,
  `PITESTI`, `RASOVA`, `SIBIU`, `SNAGOV`, `TIRGO`. This was established by
  scoring every county/map pair on terrain fit. The decisive test: in
  this order, **all** bridge sites in all 12 counties sit on a
  rocky-shoreline tile (934/935/936/1439) with water no more than 2 tiles
  away. No other assignment does. The EXE's display-name list uses a
  different order (Ostrov last), so don't use it for this.
- **type**: `0` bridge, `1` tower, `2` fortification, `3` stronghold. This
  is the order the game's own messages list them in. The engine merges
  `2` and `3` into one **castle** category (see levels below).
- **x, y**: tile coordinates on the county's 128×128 grid (the same grid
  as Section A and the Tiled map). A site is the **top-left corner of the
  building's footprint**, not its centre.

### Prefab footprints

Four `u8[4][42]` tables, indexed `type * 42 + slot`, give each
`(type, slot)` prefab's source rectangle in `BUILDING.MAP`'s grids
(`x0, y0` inclusive, `x1, y1` exclusive):

| VA         | file offset (EN) | field |
| ---------- | ---------------- | ----- |
| `0x46b1a0` | `0x69da0`        | x0    |
| `0x46b248` | `0x69e48`        | y0    |
| `0x46b2f0` | `0x69ef0`        | x1    |
| `0x46b398` | `0x69f98`        | y1    |

So a building's **footprint** (the space it needs) is
`(x1 - x0) × (y1 - y0)` tiles. The rectangle is also where to cut its art
out of `BUILDING.MAP`. That's future work, and nothing here depends on it.

#### Castles (types 2 + 3)

| level | type/slot      | size                  | ground | notes                  |
| ----- | -------------- | --------------------- | ------ | ---------------------- |
| 1     | fort 0         | 11×11                 | grass  |                        |
| 2     | fort 1         | 15×15                 | grass  |                        |
| 3     | fort 2         | 18×19                 | grass  |                        |
| 4     | strong 0       | 21×21                 | grass  |                        |
| 5a    | strong 1       | 31×27                 | grass  | unmoated branch        |
| 6a    | strong 2       | 41×40                 | grass  | unmoated branch        |
| 5b    | strong 3       | 30×29                 | grass  | moated branch          |
| 6b    | strong 4       | 39×34                 | grass  | moated branch          |
| 7b    | strong 5       | 49×48                 | grass  | moated branch          |
| rock  | fort 3 / 4 / 5 | 14×15 / 18×17 / 21×21 | rock   | castles on rock ground |

That's 9 castle levels plus 3 rock-ground alternatives, one per compound
in `buildings.tmj`. Across all counties, castle footprints lie on ≥96%
grass-coloured tiles and the rock variants on 100% rock. Only `GIURGIU`
places rock castles (fort 3 and 4). Fort 5 is never placed.

One physical castle site is listed once per level, each entry with that
level's own top-left, and all of them centred on the same point (e.g.
`BRASOV`: every level centres on about (84.5, 26.5)). To get physical
sites, group entries by footprint centre (±5 tiles). A site then lists a
**prefix of the upgrade chain**: `F0 → F1 → F2 → S0`, then either
unmoated `S1 → S2` or moated `S3 → S4 → S5`. That prefix is also the
highest level the site can reach. Observed sets range from `F0` alone
(27 sites) to all nine levels (4 sites).

#### Towers (type 1)

Slots 0–2, each 2×3 tiles. Slot 0 sites are on grass. Slots 1 and 2 sit
on rock (about 99%). These are ground variants, not upgrade levels.

#### Bridges (type 0)

All 42 slots are used. Each is a bridge of a given **material**, **orientation**
(vertical or horizontal), **width** and **length**. Every family comes in
both orientations. Material comes from the average
colour of the prefab's tiles: brown is wood, grey is stone. Wood bridges
are always 1 tile wide, so only one small unit can cross. Stone bridges
are 2 or 3 tiles wide.

| slots | material | orientation | bank  | width | lengths                  |
| ----- | -------- | ----------- | ----- | ----- | ------------------------ |
| 0–2   | wood     | vertical    | grass | 1     | 3, 4, 5                  |
| 3–6   | wood     | vertical    | rock  | 1     | 2, 3, 4, 5               |
| 7–10  | stone    | vertical    | grass | 2     | 3, 4, 5, 6               |
| 11–16 | stone    | vertical    | grass | 3     | 4, 5, 6, 7, 8, 11        |
| 17–19 | stone    | vertical    | rock  | 2     | 3, 5, 6                  |
| 20–22 | wood     | horizontal  | grass | 1     | 3, 5, 5                  |
| 23–25 | wood     | horizontal  | rock  | 1     | 3, 5, 5                  |
| 26–29 | stone    | horizontal  | grass | 2     | 3, 4, 5, 6               |
| 30–37 | stone    | horizontal  | grass | 3     | 4, 5, 6, 7, 8, 9, 10, 11 |
| 38–40 | stone    | horizontal  | rock  | 2     | 3, 4, 6                  |
| 41    | stone    | horizontal  | rock  | 3     | 4                        |

Most shapes exist twice, as a **grass-bank** and a **rock-bank** copy. The
deck tiles are identical and only the end caps differ: stone vertical
grass caps 1225/1229 vs rock caps 1064/1066, wood vertical 1207/1209 vs
920/921, wood horizontal 1210/1212 vs 922/923, stone horizontal 1238/1254
vs 1241/1257. The county sites that use the rock-bank slots all meet
rock or cliff terrain at both ends. So the second wood run and the "alt.
art" stone runs are bank variants. They are not the damaged state of the
other slots: a rock-bank bridge has its own `damaged` art, and the `ruined`
layer holds something only inside stone-wide bridges, grass and rock alike
(see "Bridge art in the three layers" below). The rock-bank slots are a fixed table in
`scripts/dracula-exe/building-sites.ts`. A bridge site is the top-left of
its footprint on the near bank, and the footprint spans the water.

Slots 21 and 22 are both 5×1 on grass. Slot 21's rect (and rock slot
24's) is 5 long, but the bridge art is 4 long plus one stray neighbouring
tile. The `prefabs` layer keeps the rect as the executable defines it.

### Gates

A castle's gates are hard-coded too, per `(type, slot)`, in the same
building-object initialiser (English build `0x40f130`, the `switch` from
`0x40f2b1`; type 3's slots go through the jump table at `0x40f880`). Each
gate is a tile `(gx, gy)` relative to the building's site, plus a floor
flag (`0` grass, `1` stone). The gate's 3×2 block of tiles starts one tile
below it: `(gx..gx+2, gy+1)` and `(gx..gx+2, gy+2)`.

| type/slot | first gate `+0x2740, +0x2744` | floor `+0x2748` | second gate `+0x274c, +0x2750` | floor `+0x2758` |
| --------- | ----------------------------- | --------------- | ------------------------------ | --------------- |
| fort 0    | 4, 8                          | 0               | —                              | —               |
| fort 1    | 5, 12                         | 0               | —                              | —               |
| fort 2    | 7, 16                         | 0               | —                              | —               |
| strong 0  | 9, 18                         | 0               | (same)                         |                 |
| strong 1  | 14, 24                        | 0               | (same)                         |                 |
| strong 2  | 19, 37                        | 0               | 19, 24                         | 0               |
| strong 3  | 13, 22                        | 1               | (same)                         |                 |
| strong 4  | 18, 28                        | 1               | (same)                         |                 |
| strong 5  | 23, 41                        | 1               | 23, 28                         | 0               |

Towers (`0x40f845`) get a gate field too, but the gate cursor
(`FUN_00451fd0`) and the building's passability setup (`0x40f92b`) only
handle types above 1. Rock forts
(fort 3–5) get no gate. Only strongholds 2 and 5 use the second gate (the
cursor routine `FUN_00451fd0` tests slot 2 or 5); the others write the
first gate's position into it as well.

The open flags are `+0x27bc` (first gate) and `+0x27c0` (second), flipped
by `0x4109f0` / `0x410ac0`. `FUN_0040f9c0` (first gate) and `FUN_004101d0`
(second) write the block's 6 tiles into the battle tile grid. They are
called after every toggle and once when the building is stamped by its
hit points (`FUN_00412110`, e.g. `0x4124d5`/`0x4124dc`), so the EXE's
block replaces whatever `BUILDING.MAP` put there. For each of the 3
columns `i`, with `f = 3 * floor` and the gate cell's hit points `hp` (the
building's per-tile grid at `+0x34`, `50` tiles per column):

| state            | `hp > 180` (intact) | `0 < hp ≤ 180` (damaged) | `hp ≤ 0` (broken) |
| ---------------- | ------------------- | ------------------------ | ----------------- |
| shut, top row    | `0x520 + f + i`     | `0x550 + f + i`          | `0x580 + f + i`   |
| shut, bottom row | `0x530 + f + i`     | `0x560 + f + i`          | `0x590 + f + i`   |
| open, top row    | `0x5a0 + f + i`     | `0x62d + f + i`          | `0x64d + f + i`   |
| open, bottom row | `0x5b0 + f + i`     | `0x63d + f + i`          | `0x65d + f + i`   |

In `BATTLE.ART` (16 tiles of 40 px per row, see `tileSource`):

| tiles                            | rect (x, y, x2, y2)     | what                          |
| -------------------------------- | ----------------------- | ----------------------------- |
| `0x520`–`0x522`, `0x530`–`0x532` | `0, 3280 – 120, 3360`   | shut doors, grass             |
| `0x523`–`0x525`, `0x533`–`0x535` | `120, 3280 – 240, 3360` | shut doors, stone             |
| `0x5a0`–`0x5a2`, `0x5b0`–`0x5b2` | `0, 3600 – 120, 3680`   | open doors swung aside, grass |
| `0x5a3`–`0x5a5`, `0x5b3`–`0x5b5` | `120, 3600 – 240, 3680` | open doors swung aside, stone |

`BUILDING.MAP` agrees with the intact shut tiles: its variant 0 holds
`0x520 + f + i` / `0x530 + f + i` at every gate block above, except on
stone, where the middle bottom tile is `0x145` (the EXE draws `0x534`).
Its variant 1 holds the shut damaged tiles (`0x550`… / `0x553`…), the torn
doors that the engine shows for a broken gate. The open damaged and
broken tiles on stone (`0x630`… and `0x650`…) land on rock in the
16-per-row reading of the atlas, while the stone versions of those pieces
sit at `400, 3920 – 520, 4080` (`0x62a`… and `0x64a`…). Either the EXE's
tile rects for these indices differ from `tileSource` or the original
shows rock there; this is unresolved, and the remake draws the stone
versions.

### Extracting

`scripts/dracula-exe` reads the tables: `parseBuildingSites` takes the
executable's bytes and returns every county's sites, keyed by county name.
It finds the tables through the PE section table (`parsePe`, `readVa`), not
through fixed file offsets. Castle entries are grouped into physical sites
by **footprint overlap**, taken in upgrade order. Grouping by centre isn't
enough, because near the map edge the big levels are pushed inward and
their centres drift. Bridge entries are grouped by their shared top-left
corner, and towers are one site each. The county converter writes the
result into each county's `constructions` layer (see "Converting to
Tiled" below).

A bridge site is **one crossing with an upgrade chain**, like a castle
site: its slots share the same top-left corner and orientation, and go
from wood (1 wide) to stone (2 wide) to wide stone (3 wide).

For another build of the executable (another language edition, say), check
that the VAs in `BUILDING_SITE_TABLE_VAS` still point at the tables. The
building-object initialiser listed under "Addresses" is where to look them
up again.

## The search for a separate ground layer — closed

For a while the working theory was that a county's base terrain graphic
lived _outside_ the `.MAP` files, because Section A looked like a sparse
decoration overlay (only ~3.5% of its cells appeared to reference opaque
terrain) and Section B's `lo` is empty. Both observations were artifacts of
reading the atlas on the wrong 64×64/10-column grid, which sent most cells
to the wrong part of the sheet.

On the measured 40×40/16-column grid there is nothing missing, so the
search is closed. The candidate locations were each checked anyway, to rule
them out on their own evidence rather than by inference:

| candidate                                  | verdict                      | evidence                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Section A itself                           | **this is the ground layer** | 100% of non-zero `lo` in all 12 counties hit fully opaque tiles; full 16,384-cell coverage; renders as seamless terrain                                                                                                                                                                                                                                                                           |
| `BATTLE.ART` beyond the referenced indices | ruled out                    | the 12 counties use 451 distinct indices, max 1471; tiles 1472–3743 are only **5.6% fully opaque** — they are unit frames, siege engines, banners and UI on the teal key, not terrain                                                                                                                                                                                                             |
| `ART/MINIMAP.WG`                           | ruled out                    | 4,896 bytes total. One county's Section A alone is 32,768 bytes / 16,384 cells; this file holds 1,632 records. Too small for even one county, let alone twelve — true under _any_ interpretation of its contents. What it is: the battle minimap's palette colour per map tile and fog level, 1,632 tiles × 3 (`MiniMap.wg[tile * 3 + fog]`, FUN_0044fc40; see `EXE_FORMATS.md`, "Shadow of war") |
| `ART/LOADING.ART`                          | ruled out                    | decodes as a single 640×480 PCX: a pre-rendered loading screen ("Gone Fishing! Wait a second…"), one picture, no tile structure                                                                                                                                                                                                                                                                   |
| `AUDIO/CHECK.BIN`                          | ruled out                    | the file is **0 bytes**                                                                                                                                                                                                                                                                                                                                                                           |
| the `.WG` container generally              | ruled out; also a misnomer   | every `AUDIO/**/*.WG` begins `52 49 46 46 … 57 41 56 45` — plain RIFF/WAVE audio. `MINIMAP.WG` does not, so `.WG` is not one format; the extension is reused for unrelated files                                                                                                                                                                                                                  |

A sweep of every file on the CD by size closes the remaining gap: apart
from the `.MAP` files themselves, nothing outside the `.ART` sheets and
`CINEMA/INTRO.CIN` (video) is even large enough to hold twelve per-county
ground layers, and the `.ART` sheets are all accounted for as single
images or as the shared atlas.

**Decision: the ground layer is `COUNTIES/<NAME>.MAP` Section A**, rendered
through the `BATTLE.ART` atlas on the 40×40/16-column grid, column-major,
with index 0 drawn as a real tile. The fallback of classifying terrain from
Section B's `hi` bitmask is **not needed and should not be used for
graphics** — `hi` is the unit-movement collision mask (bit 2 = impassable)
and is the right source for the pathfinding grid, which is a different job.
It is not a general terrain classifier, and in particular it does not
answer where buildings may be placed.

### Reproducing the evidence

The rendered images behind the claims above are deliberately **not
committed**: a composite of a county's Section A is a faithful reproduction
of the original artwork, and this repository is public (see "Test fixture
strategy" below). To regenerate them locally with `.cd/` present, decode
`ART/BATTLE.ART` with `src/lib/art`, then for each Section A record at flat
index `i` draw tile `lo` at `x = i / 128`, `y = i % 128`:

```
image(x, y) = extractTileRgba(decodePcx(BATTLE.ART), lo)
```

`TIRGO` comes out as grass and dirt with a rocky ridge system through the
upper half and a stone-banked river across the lower third; `RASOVA` as a
wide river delta between stone flats and grassland. Rendering Section B's
`hi` over the same coordinates (0 = open, 4 = blocked) lands the blocked
cells exactly on that river, those ridges and the tree clusters.

## `COUNTIES/BUILDING.MAP` — 983,040 bytes = 15 × 128×128 grids

Same overall byte size as 3 county files, but it is **not** three county
maps, nor laid out like one. It is a series of **fifteen 128×128 grids**,
each exactly like a county's Section A: 4-byte records (`u16 lo`, `u16 hi`,
little-endian), stored column-major (`offset = gridOffset + (x*128 + y) *
4`). Grid `k` starts at byte `k * 65536`, so each 327,680-byte "block" holds
five grids. Parsed by `src/lib/building-map`.

| grid  | offset              | non-zero `lo` | max `lo` | `hi` distinct (non-zero cells)                         |
| ----- | ------------------- | ------------- | -------- | ------------------------------------------------------ |
| 0     | `0x00000`           | 15,913/16,384 | 1447     | `0`                                                    |
| 1     | `0x10000`           | 4,940         | 1449     | `0`                                                    |
| 2     | `0x20000`           | 2,767         | 1451     | `0`                                                    |
| 3–6   | `0x30000`–`0x60000` | 0             | —        | `4,8,12,16,32,128,256` (5,230 / 3,788 / 2,157 / 2,944) |
| 7–10  | `0x70000`–`0xA0000` | 0             | —        | `4,12,64,128` (5,959 / 3,802 / 1,655 / 2,715)          |
| 11–14 | `0xB0000`–`0xE0000` | 0             | —        | `4` (149 / 189 / 235 / 194)                            |

The first three grids hold tiles (`BATTLE.ART` atlas indices, all ≤ 1451,
inside the terrain tileset's verbatim range), drawn on one shared canvas
and aligned cell-for-cell:

- **Grid 0 — interior view.** Open buildings seen from above: wooden
  floors and the walls around them, on a plain grass fill (atlas tiles
  1382–1387). Every cell is a real tile: the 471 zero cells are atlas
  index 0, the plain ground tile, running as seams and lines through the
  building interiors — not holes. Every tile in this grid is fully opaque.
- **Grid 1 — damaged exterior.** Battlements and red roofs. Where non-zero,
  the tile **replaces** the interior tile under it; `0` means no overlay.
  Only 229 of its 4,940 cells use a tile with any transparency.
- **Grid 2 — ruined state.** Crumbled walls with the interior still
  showing through, with the same alignment and semantics as grid 1 (34 of
  its 2,767 cells use a tile with any transparency).

Rendered, grid 0 shows **12 castle compounds**:

- 5 unmoated castles of increasing size down the left column;
- 1 large unmoated castle (top centre);
- 1 large moated castle (top right);
- 3 small castles on stone pads (right column);
- 2 moated castles (bottom);

plus two strips of loose wall, gate and palisade pieces. 121 overlay cells
(in both grid 1 and grid 2) lie on the grass fill just outside the walls —
hedge and rubble spill that belongs to the buildings.

Each compound is very likely one building "prefab", assembled once here
from atlas tiles and stamped into a county's Section A wherever that
building stands, rather than every county re-authoring every building tile
by tile. The file carries **no building names or identifiers** (no text at
all), and nothing else on the CD provides them.

Grids 3–14 have all-zero `lo` and carry only flag values in `hi`, the same
bitmask vocabulary as a county's Section B `hi` plus the extra bits
`8,16,32,64,128`. Their meaning, and which flag region belongs to which
building, is unresolved (see "Open questions" below).

> **Correction.** Earlier revisions of this document read each 327,680-byte
> block as a county file (a 128×128 Section A, then one 256×256 Section B),
> described eleven compounds, and noted that "block 0's Section B `lo`"
> held a second layer of tile data (7,707 non-zero cells, 554 distinct
> indices, max 1451). That reading is **wrong for this file**: block 0's
> "Section B" is grids 1–4, i.e. the two 128×128 overlay grids above
> (4,940 + 2,767 = 7,707 cells) followed by two flag-only grids. Drawn as
> one 256×256 grid, the buildings come out squashed and duplicated.
> Likewise the "Section A `hi`" of blocks 1 and 2 is the `hi` of grids 5
> and 10.

## Converting to Tiled

A county converts to a Tiled map, drawn with the committed
`public/maps/terrain.tsx` tileset, with:

```
npm run convert:map -- FAGARAS
```

The name is case-insensitive (`BUILDING` converts `BUILDING.MAP` instead;
see "Converting `BUILDING.MAP`" below). The script reads
`COUNTIES/<NAME>.MAP` and `DRACULA.EXE` (for the building sites) from the CD
data (`DROTR_CD_DIR`, defaulting to `.cd/`) and writes
`public/maps/<name>.tmj`. The raw `.MAP` is never committed, but the
converted `.tmj` is (all 12 counties: `fagaras.tmj`, `sibiu.tmj`, `brasov.tmj`, `rasova.tmj`, `pitesti.tmj`, `hirsova.tmj`, `snagov.tmj`, `braila.tmj`, `giurgiu.tmj`, `tirgo.tmj`, `cuerta.tmj` and `ostrov.tmj`). The output is deterministic,
so re-running the script over an up-to-date file changes nothing.
The generated `edge-*` spawns are always rebuilt from the `.MAP` data. Any
other spawn point placed by hand in an existing county `.tmj` is carried
over into the new output rather than discarded (after the generated ones,
given a fresh object id if its id clashes with one of theirs); everything
else is regenerated. A file last saved from the Tiled editor is therefore
rewritten in the converter's own formatting, with its hand-placed spawns
intact.

Hand-added blocked cells in the `collision` layer are kept too: a rerun
takes the union of the blocked cells in the existing file and the freshly
built layer. Blocks derived from the `.MAP` data therefore still change
with it, but a block added by hand (several committed counties carry a few:
braila, cuerta, giurgiu, hirsova, rasova, sibiu, snagov, tirgo) can't be
removed by the converter, and a cell hand-cleared in Tiled is blocked again
on the next rerun. Hand edits to any other layer are not kept.

All 12 counties convert in one go with:

```
npm run convert:maps
```

which runs the same conversion for each county in turn, reports any
that fail, and exits non-zero if one did. It doesn't include
`BUILDING.MAP`.

`src/lib/county-map` does the pure parsing and
`scripts/county-map/county-map-tiled.ts` builds the Tiled JSON.

The map is 128×128 tiles of 40 px, matching the tileset, and references
`terrain.tsx` as its only (external) tileset, at `firstgid` 1. It has four
layers:

- **`terrain`** — Section A, the full ground layer: `gid = tile index + 1`,
  so index 0 is gid 1 and gid 0 never appears. Purely cosmetic: the
  engine's collision grid never reads it.
- **`spawns`** — one point object per map-edge signpost (tile 701, see
  "Map-edge signposts" above), named `edge-1`, `edge-2`, … in row-major
  scan order (by y, then x), with no team or colour: which side uses a
  spawn is up to the scenario (`claimSpawn`). A signpost's own tile is
  blocked, so its spawn goes at the centre (`x*40+20, y*40+20`) of the
  nearest walkable tile of the collapsed collision grid, stepping inward
  from the border it sits on; a corner signpost steps diagonally, along
  both axes at once. If none of the 3 tiles inward is walkable, the
  conversion fails rather than put a spawn in a blocked cell. The
  `edge-` prefix is reserved for these generated spawns: a hand-placed
  spawn with that prefix would be treated as generated and replaced on
  the next conversion. Other spawns (e.g. owner/defender ones, which the
  `.MAP` doesn't encode) are placed by hand.
- **`collision`** — hidden by default. Section B collapsed to one
  value per tile (blocked once 2 or more of its 4 subcells are; see "Test
  fixture strategy" below), drawn as the collision-marker tile
  (`COLLISION_MARKER_TILE_ID`, see [`ART_FORMAT.md`](./ART_FORMAT.md),
  "Terrain tileset export") where blocked and left empty (gid 0) where
  open. This is the engine's actual
  collision source (`parseTiledMap` in `src/game/map/load-tiled-map.ts`
  blocks every cell whose gid here is non-zero); it's hidden purely so it
  doesn't draw over `terrain` by default, and can still be switched on, in
  the Tiled editor or through the engine's `tile-layers` debug option.
- **`constructions`** — one point object per place a building can stand,
  from `DRACULA.EXE` (see "Building sites: extracting them from
  `DRACULA.EXE`" above). Each point's Tiled class (`type`) is its category
  (`bridge`, `tower` or `castle`), and it's named `<category>-<n>`. It sits
  at the centre of the site's first level. Its properties are:
  - `levels`: every level the site can hold, comma-separated, in upgrade
    order. Castles use `1`–`4`, then `5-unmoated`, `6-unmoated`,
    `5-moated`, `6-moated`, `7-moated`, or `rock-1`–`rock-3` on rock
    ground. Bridges use `wood`, `stone` and `stone-wide`. Towers use
    `grass`, `rock-1` and `rock-2`.
  - `footprint:<level>`: the tiles that level occupies, as
    `x,y,width,height`.
  - `orientation` (bridges only): `vertical` or `horizontal`.

  The engine doesn't read this layer yet.

For `FAGARAS` the collapsed Section B mask blocks **5,188** of 16,384
tiles: every tile with 2 or more of its 4 subcells blocked. Per tile, the
number of blocked subcells is 0 for 10,748 tiles, 1 for 448, 2 for 1,049,
3 for 824 and 4 for 3,315 — so the 2-or-more rule blocks the last three
groups (1,049 + 824 + 3,315 = 5,188), rather than only the all-four group
(3,315) that an earlier, stricter rule used. Requiring all four left most
cliff and partial-rock tiles walkable, since they typically mark only two
or three of their subcells; requiring a majority instead keeps them
impassable. An even earlier per-tile classification of the `terrain`
tileset (since removed — see [`ART_FORMAT.md`](./ART_FORMAT.md), "Tile
walkability") blocked a different **5,152**, which happens to be close to
the 2-or-more figure but was arrived at independently and no longer
applies.

### Converting `BUILDING.MAP`

```
npm run convert:map -- BUILDING
```

converts `COUNTIES/BUILDING.MAP` **as-is** into one Tiled map,
`public/maps/buildings.tmj` (committed), on the same terms as a county —
128×128 tiles of 40 px, `terrain.tsx` at `firstgid` 1, `gid = atlas index +
1`, deterministic output. `scripts/county-map/building-map-tiled.ts` builds
it. Its layers, back to front:

- **`terrain`** — grid 0, the interior view, every cell set (index 0 is
  gid 1). Purely cosmetic: the engine's collision grid never reads it.
- **`damaged`** — grid 1, **hidden**. Empty (gid 0) where the grid is 0.
- **`ruined`** — grid 2, **hidden**. Empty (gid 0) where the grid is 0.

So by default only the interior view shows. The engine loads both overlays
but starts them hidden; to see the buildings damaged or ruined, toggle
`damaged` or `ruined` on, in the Tiled editor or through the engine's
`tile-layers` debug option (`?debug=tile-layers`).

- **`collision`** — hidden, and currently **all open** (every gid 0). Real
  building collision isn't derived yet — the candidates are the `damaged`
  overlay's footprint or `BUILDING.MAP`'s unread flag grids 3–14 (see
  "Open questions for later" below) — so a unit can walk straight through
  a building until a follow-up fills this in.
- **`spawns`** — an empty object layer (the loader requires one).
- **`prefabs`** — one rectangle object per building prefab, marking where
  its art sits in this map, so it can be copied onto a county construction
  site. The rect is exactly the prefab's source rectangle from
  `DRACULA.EXE` (see "Prefab footprints" above), in pixels (tiles × 40),
  and the object's class (`type`) is its category, so the `tile-layers`
  debug colours apply. 72 objects: 57 bridges (42 from slots, 15 spare), 3 towers, 12
  castles. No two rects overlap. Names:
  - `castle-<level>`, e.g. `castle-5-moated`;
  - `tower-<level>`, e.g. `tower-rock-1`;
  - `bridge-<level>-<orientation>-<bank>-<slot>`, e.g.
    `bridge-stone-vertical-grass-9`. The slot keeps names unique, since
    two slots can share a shape;
  - `bridge-<level>-<orientation>-<bank>-spare-<length>` for a spare
    bridge (below), e.g. `bridge-stone-wide-vertical-rock-spare-5`.

  The levels are the ones the county `constructions` layer uses. String
  properties: `category`, `level`, `slot` (an int), and for bridges
  `orientation` (`vertical` | `horizontal`) and `bank` (`grass` | `rock`).
  A spare bridge has no `slot`.
  `castle-rock-3` is marked although no county places it. A bridge prefab
  is identified by slot; the county layer doesn't carry the slot, so
  resolving a site's level to a slot is up to whoever places the building.
  The rects mark where a bridge's tiles sit, in all three layers alike.
  `BUILDING.MAP` has no separate damaged-bridge prefabs; what its `ruined`
  layer holds for bridges is described under "Bridge art in the three
  layers" below.

  **Spare bridges**: 15 complete bridges that no executable slot points at
  (217 `damaged` cells lie outside every slot rect). They are found by
  grouping the damaged overlay's bridge tiles into connected pieces and
  dropping the cells inside slot rects, and are listed in
  `scripts/county-map/spare-bridges.ts`, each with both end caps and a full
  deck. Bank follows the end caps as for slot bridges. They are: three
  2-tile wood bridges (one vertical grass at x 12, y 5; horizontal grass at
  x 18, y 25; horizontal rock at x 18, y 27), stone-wide vertical grass
  bridges of length 10 (x 17–19, y 9–18) and 9 (x 23–25, y 7–15), stone
  vertical rock bridges of length 4 (x 20–21, y 29–32) and 7 (x 26–27,
  y 29–35), a length-7 stone horizontal grass bridge (x 39–45, y 40–41),
  four stone-wide vertical rock bridges of lengths 4–7 side by side (x 51–62,
  y 40–46), and three rock horizontal bridges (stone, length 5, x 28–32,
  y 48–49; stone-wide, lengths 5 and 6, x 25–29 and x 30–35, y 50–52).
  Their `ruined` cells follow the same rule as slot bridges (below). Nine `damaged` cells are neither inside a rect nor part of a bridge, and
  stay unmarked: single tile 1386 cells at (18, 33) and (18, 36), tile 2
  at x 21, y 56–58, and four tile 1382 cells at x 29–31, y 92–93.

The converter also reads `DRACULA.EXE` for the `prefabs` layer.

#### Bridge art in the three layers

A bridge looks different in each of the three layers. Slot and spare
bridges are alike, and so are grass and rock banks, apart from the end
caps. Taking a stone-wide bridge (3 across):

| layer     | what it holds for a bridge                                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `terrain` | a clean bridge: end caps 1216–1223, deck tile 325                                                                                           |
| `damaged` | a dark, scorched-looking deck: end caps 1224–1231, deck tile 357                                                                            |
| `ruined`  | tile 389 (a brown dirt strip) down the middle column only, from the second cell to the second-last. Nothing on the end caps or edge columns |

Only stone-wide bridges have any `ruined` cells (slots 11–16, 30–37 and 41,
and the spare stone-wide ones). Wood bridges and 2-wide stone bridges have
none. All these tiles are fully opaque, so none of this is a compositing
artefact. No county map uses any of these bridge tiles, so counties give no
reference for how a bridge should look.

What the three states mean is **not settled**. The leading interpretation,
which is a hypothesis and not something the data shows:

- A ruined bridge is mostly gone. Its `ruined` cells are the debris or
  remains left in the river, which is why they are a strip and not a whole
  deck.
- On a county site the ground under a bridge is water. So the clean
  `terrain` bridge is only a backdrop in `buildings.tmj`, and the `damaged`
  dark deck may simply be how a normal bridge looks over water.

Placing a building on a county site copies the prefab's `terrain` layer,
the undamaged building (see `stampBuildings` in
`src/game/map/building-placement.ts`), bridges included. The `damaged` and
`ruined` overlays are for a partly and fully destroyed building and are
not placed yet. The later damaged-bridge work
should check this hypothesis by rendering both states over county water.

In the engine it is the `buildings` map; view it with the `empty`
scenario, which spawns nothing and is allowed on every map
(`/game?map=buildings&scenario=empty`).

## Open questions for later

- Building collision. Scenarios can place prefabs onto county construction
  sites (the `buildings` hook on a scenario), but placing one does not touch
  the collision layer, and what a building should block is still
  undetermined.
- What `BUILDING.MAP`'s flag grids (3–14, `hi` values `4, 8, 12, 16, 32,
64, 128, 256`) mean, and which flag region belongs to which building
  (same coordinates? a lookup by index?). They come in three runs of four
  grids with distinct vocabularies (see the table above). Also, whether a
  building's placement _into_ a county map is recorded anywhere. It isn't
  in the county file itself: no county contains any prefab building tile
  (see "Buildable locations" above).
- What the Section B `hi` bits _other than_ bit 2 mean, including what
  bit 8 (`256`) marks on the water blobs and cliff-rim subcells it occurs
  on. `BUILDING.MAP`
  shows more bits set (`8,16,32,64,128`) than any county file (`4,256`
  only), so county data alone won't resolve the rest.
- Whether Section A's `hi` field is ever non-zero in a _county_ file (only
  ever seen non-zero in `BUILDING.MAP`'s flag grids so far).

What `DRACULA.EXE` does with the bits is in [`EXE_FORMATS.md`](./EXE_FORMATS.md#cell-flag-0x100000-fun_00412110-fun_0044a4e0-fun_0044abc0):
bit 4 (`16`, cell value `0x100000`) marks tower insides and wall walks and only
comes from `BUILDING.MAP` (no county file has it), and bit 8 (`256`, cell value
`0x1000000`) stops a shooter's line of fire in battle.

Resolved since: Section B's cell order (column-major, same as Section A),
whether a separate ground layer exists elsewhere on the CD (it does not),
whether county files carry buildable-location markers (they do not), and
where build spots come from (`DRACULA.EXE`) — all covered in their
sections above.

## Test fixture strategy

The real `.MAP`/`.ART` files described above live locally under `.cd/` (a
gitignored copy of the original game's CD data, e.g. `.cd/COUNTIES/*.MAP`
and `.cd/ART/BATTLE.ART`/`BATTLE.png`). They are original commercial game
assets, this repository is public, and redistributing them would be a
copyright/redistribution risk — so `.cd/` stays local-only and gitignored.
(Since then the decoded game assets, including copies of the `.MAP` files,
are committed under `public/assets/`; see [`ASSETS.md`](./ASSETS.md). The
tests below still use synthetic fixtures, and those that need the real CD
skip without it.)

The `.ART` decoder added since follows exactly this strategy — synthetic
in-memory PCX fixtures for the format-level tests, plus recorded hashes
(never pixels) of real tiles. See
[`ART_FORMAT.md`](./ART_FORMAT.md).

The county `.MAP` parser, `src/lib/county-map`, and its converter,
`scripts/county-map` (see "Converting to Tiled" above), follow it too.
Their tests use a **synthetic fixture** (`src/test/county-map-fixture.ts`):
a hand-built, in-memory 327,680-byte buffer with a handful of Section A
`lo` tile indices and Section B `hi` flag values (`4`, `256`) set, never a
trimmed copy of a real county file. That's enough to exercise the
section-offset math, the 128×128 / 256×256 **column-major** decoding (file
order: `offset = (x*size + y) * 4`), and the two-`u16`-per-record layout
without shipping any original game data. The parser reads the file
column-major but stores both grids **row-major** (`[y*size + x]`), like
every other grid in the engine. The `BUILDING.MAP` parser, `src/lib/building-map`,
does the same with its own synthetic 983,040-byte fixture
(`src/test/building-map-fixture.ts`). No tests run against the real files.

The parser treats a Section B subcell as blocked when `hi != 0`, so a
subcell carrying only `256` counts (see "`256` is not a third terrain
class" above). `collapseCollisionMaskPerTile` folds the 2×2 subcells down
to one value per tile, which is blocked when **2 or more** of its
4 subcells are — a majority rather than all four, so cliffs and other
partially-solid tiles still block movement.
