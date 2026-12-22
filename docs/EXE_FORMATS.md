# Data formats and game facts recovered from DRACULA.EXE

Facts recovered with REA (Ghidra 12.2) from the English `DRACULA.EXE` (sha256 cf1d23cc…15f5), each with the
function or address it comes from and how sure it is (see [`REVERSE_ENGINEERING.md`](./REVERSE_ENGINEERING.md)
for the method and the meaning of *observed* / *inferred* / *design*).

Function names (`FUN_0044a1e0`) are Ghidra's, named by address; regenerate the pseudocode with
`rea decompile-all DRACULA.EXE --provider ghidra` (the dump is not committed). The code that decodes these
formats is in `scripts/assets/` (`pcx.ts`, `art.ts`, `exe/`) and `src/game/formats/map.ts`; the EXE tables become
`public/assets/gamedata.json`, `unit-sprites.json` and `sound-ids.json` when you run `npm run assets`.

This page is the index of everything recovered. Topics with their own page go deeper there:
[`ART_FORMAT.md`](./ART_FORMAT.md), [`MAP_FORMAT.md`](./MAP_FORMAT.md), [`CAMPAIGN_RULES.md`](./CAMPAIGN_RULES.md),
[`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md), [`PROJECTILES.md`](./PROJECTILES.md).

## .ART — ZSoft PCX (observed + verified)
- Loader `FUN_0041e250` (Art\Battle.art) / `FUN_0041b590`→`FUN_0041dcf0` (Art\Menu.art): reads a 0x80 header and
  checks bytes 1..3 = `05 01 08` (version 5, RLE, 8 bpp) and the palette-info word at 0x44 == 1, then allocates a
  DirectDraw surface of (xmax-xmin+1)×(ymax-ymin+1).
- Standard PCX RLE (`b>=0xC0` → run of `b&0x3F`), 1 plane, 256-colour palette trailer (`0x0C` + 768 bytes).
- Verified: all 6 .ART files decode exactly to the palette trailer (0 bytes left).
  BATTLE 640×9367, COUNCIL 640×3594, MENU 640×1909, CREDITS 640×524, DEMO/LOADING 640×480.
- Transparent colour key for sprites: palette index 37 (RGB 0,251,192) — observed (pixel at 0,4160), blits use
  `BltFast(...,0x11)` = DDBLTFAST_SRCCOLORKEY in `FUN_0041bb70`. Tiles use plain BltFast (0x10) in `FUN_0041bb20`.

## .MAP — county map (observed + verified)
Loader `FUN_0044a1e0` (index→filename switch, 12 counties Braila..Tirgo in alphabetical order = county id 0..11):
| offset | size | content |
|---|---|---|
| 0x00000 | 0x10000 | 128×128 `uint32` tile indices, **column-major** `tiles[x*128+y]` (`FUN_0044fe00`) |
| 0x10000 | 0x40000 | 256×256 `uint32` cell flags, **column-major** `cells[x*256+y]`, 20 px cells (`FUN_0044aa90`, `FUN_0044abc0`, `FUN_004222f0`); see the correction under "Phase 6" |
- Tile size 40×40 px (draw loop stepping 0x28 in `FUN_0044fe00`). The source RECT comes from a table at
  battle object+0x10138 (16 B per tile), filled once by `FUN_0044a410` (called from the battle start `FUN_0044a4e0`
  while object+0 is 0, after it has read `Art\MiniMap.wg` into object+0x16738): 0x660 = 1632 RECTs, tile *i* =
  `((i%16)*40, floor(i/16)*40)` to +40 on both axes, so rows 0..101 of BATTLE.ART (y up to 4080). Observed; it matches
  the layout first inferred from the art. Its row reset (`y = 0` once `y == 0x1a4` at the last column) never fires,
  as `y` only takes multiples of 40. No other code writes the table. The maps use indices up to 1471 (3680 px rows).
- Cell flags: `0x40000` = static obstacle (tested with mask `0x4ffff` for "cell free"; low 16 bits presumably unit
  occupancy filled at runtime — all zero in files). `0x100000` = on a tower or castle wall (see "Cell flag
  `0x100000`" below); no county file has it. `0x1000000` stops a shot (see the same section).
- Viewport: 12×11 tiles drawn at screen x≥0xA0 (160 px left UI panel), scroll clamped to 0..0x74.
- BUILDING.MAP (983,040 B = 3×0x50000?) is not opened by name in the decompile; unknown.
- Rendering the 0x40000 cells as an overlay lines up with cliffs, water and trees (but see the transposition correction under "Phase 6": that check alone did not catch a transposed grid).

## Unit sprites in BATTLE.ART (observed)
Drawn by `FUN_00454f20`; tables filled with literals in `FUN_00454a00` (extracted to `unit-sprites.json` by `scripts/assets/exe/unit-sprites.ts`).
For unit type T (unit+0x188), state S (unit+0x20, 0..2), side (unit+0x10, 0/1):
- `size = tbl_7a1380[T]` (square frame, 32 or 64), `anchor = tbl_7a0f60[T]` (6 for every 32 px type, 12 for every 64 px
  type, read from `FUN_00454a00`; it is also the selection marker's inset, see below)
- `frames = tbl_7a13b0[S+3T]`, `k=(3T+S)*3+side`, `srcX = tbl_7a0fa0[k] + size*frame`, `srcY = tbl_7a1150[k] + size*dir`
- direction (unit+0x28) 0..7 selects the row, except for a juggernaut (T5) in its attack state: `FUN_00454f20`
  sets its direction to 0 first, so its 8 attack frames are one row per side (see "The juggernaut's ram" in
  [`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md)). Screen pos = unit+0x18 + cell(unit+0x180)*20 − anchor.
  With anchor 6 for 32 px and 12 for 64 px, a sprite is centred on the cells the unit covers: one cell, or the 2x2
  of a knight or siege engine (`footprintCentre` in the remake).
- Team flag: after the sprite, `FUN_00454f20` draws a second picture for types 6 and 7 (catapult, cannon), whose
  sprite is the same for both sides. It is a fixed, unanimated 7x11 crop of BATTLE.ART: x 0xa0..0xa7 for side 0 (blue),
  0xa7..0xae for side 1 (red), y 0x1018..0x1023, drawn with the same transparency as the sprites at 0x2f px right of
  and 8 px below the top-left of the unit's 64 px frame (skipped when the frame is left of the battle view's edge).
  It is in the decoded battle sheet already, so `art.json` needs no entry. Same draw for dying units.
- Selection marker: `FUN_00454f20` draws it while the unit is selected (`unit+0x16c != 0`), in 640x480 screen pixels,
  clipped to the battle view (x 0xa0..0x27f, y 0..0x1df), colours from `FUN_0041d150`. Observed:
  - Box `x0 = sprite x + anchor`, `x1 = x0 + size - 2*anchor` (likewise y), corners inclusive. With anchor 6/12 that
    is the unit's cells: 20 px for a 32 px sprite, 40 px for a 64 px one. Every corner has a 3 px black vertical tick
    (`FUN_0041bd30`), the top corners also a 3 px horizontal one (`FUN_0041bcd0`), and a black line runs along `y1`.
  - Health bar: black row at `y1-2`, fill row at `y1-1`. The fill runs from `x0+1` for
    `__ftol((size - 2*anchor - 2) * hp / maxhp) + 1` px (0x455368..0x455394: `hp` is the double at unit+0x178, `maxhp`
    the int at `0x492488 + 4*(2T + [0x7a1448 + 4T])`), so a full bar fills the 19 or 39 px between the sides. It is
    capped at 40 and at the box width, and not drawn at all when it is 1 px or less; the rest of the row is black.
    Green (0,255,0) at `hp/maxhp >= 0.5`, yellow (255,255,0) at `>= 0.25`, else red (255,0,0) (doubles at 0x469230/8).
  - State-of-mind "L" at `(x0+1,y0+1)`, `(x0+2,y0+1)`, `(x0+1,y0+2)`: unit+0x14 0 yellow, 1 blue (0x40,0x40,0xff),
    2 red. Veteran "L" at `(x1-2,y0+1)`, `(x1-1,y0+1)`, `(x1-1,y0+2)` in white when `unit+8 > 15` (the blow counter, see `EXE_BATTLE_ENGINE.md`).
  - Cut by the view's edge, the ticks, bottom line and lights are left out; the two bar rows still show while
    `y1` is within 3..0x1dc and the left or right side is on screen, the fill losing what is cut off on the left.
  - Ported in `src/game/battle/selection-marker.ts` and `selectionBoxRects` (`src/engine/render/overlays.ts`).
- Valid types: 0,1,3,4,5,6,7 (2/8 empty). The side-1 rows of type 4 (y 9408 walking, 9920 fighting and dying) lie
  past BATTLE.ART's 9367 px, and they are the only ones that do. There is no second surface: the sprites come from the
  one BATTLE.ART surface (`DAT_005ea758`, sized from the PCX header by `FUN_0041e250`), and no code ever makes a unit of
  type 4, so those rows are never drawn (see "Side-1 sprite rows past BATTLE.ART" below). A contact sheet of side 0
  aligned cleanly with the frame grids.
- Semantics of states (likely 0=move,1=attack,2=die) and type names: inferred from appearance only.

## DRACULA.CFG (observed)
`FUN_00420bf0` (read) / `FUN_00420c90` (write): 7 records × `uint32`, each read via `FUN_0045e8c0`
into object+0xA4, objects of stride 0xA8 at 0x5ea988..0x5eae20 (settings sliders). File = 28 bytes: 50,50,50,97,50,50,50.

## FILES.BIN (observed)
Plain CRLF text, *not referenced by DRACULA.EXE* (no string/xref). Installer manifest: sections `[MIN,3,0]`,
`[TYP,130,22]`, `[MAX,137,87]`, `[END]`, each followed by relative paths (install-size tiers, sizes presumably MB).

# Game data — extracted by `scripts/assets/exe/gamedata.ts` into `public/assets/gamedata.json`
Static .data tables are read straight from the EXE (`scripts/assets/exe/pe.ts` maps VA → file offset); literal initialisers and constant call arguments are read from the machine code (`scripts/assets/exe/x86.ts`).

| What | Source | Confidence |
|---|---|---|
| County ids 0..11 = Braila..Tirgo (alphabetical) | filename switch in FUN_0044a1e0 | observed |
| Weekly income per county: gold 0x46ffc8, material 0x46fff8, men 0x470028, food 0x470058 | end-of-week FUN_0043ebfb adds them to the owner's treasury (owner flag 0x6f0fe4[c*0x1f5f]) | observed |
| Calendar: week counter 0x752040 wraps after 52, year 0x48ea98 starts at 0x5b0 = 1456 | FUN_0043ebfb, FUN_004219f0 caller | observed |
| Unit tables `[type*8 + level*4]`, 9 types × 2 upgrade levels (level 0x7a1448[type]): build time 0x492368, costGold 0x4925f0, costMen 0x492638 | training FUN_00433192 (pay/refund), FUN_0043ebfb (completion when counter > time) | observed |
| attack 0x4923b0, accuracy 0x4923f8, defence 0x492440, hp 0x492488, speed 0x4924d0, range 0x4925a8, upkeep 0x4926c8, material 0x492680 | used by battle functions 0x455c10/0x45a520/0x45ae40/0x4580e0; the tables lie in the order of the Training columns "Cost, Time, Attack, Accuracy, Defence, Stamina, Speed, Range" (strings 0x491910..) | observed for defence and speed, inferred for the rest |
| **Correction (English build):** these names were first matched the wrong way round for 0x492440 and 0x4924d0. 0x4924d0 is the speed: read only by the movement function FUN_004580e0, where `0x4590cc` stores `0x4924d0[type*2 + level]` in `unit+0x48` and moves the unit that many pixels a frame; the `TIMEISOFESSENCE` cheat (FUN_00413fd0) writes 4 into it. 0x492440 is the defence, read only by the hit function FUN_0045b4d0, which takes it off every hit. | FUN_004580e0, 0x4590cc, FUN_00413fd0, FUN_0045b4d0 | observed |
| **Correction:** 0x4925a8 was first read as "range"; it is the reload: FUN_0045a520/FUN_0045ae40 fire only once unit +0x138 > value * 8, and +0x138 counts frames since the last shot (+1 per frame in FUN_004571c0, 0 after firing). The firing reach in cells (Chebyshev) is 0x492518 (statA) * 2, halved for the juggernaut (FUN_0045ae40). 0x492560 (statB) is sight (FUN_00456df0, FUN_004571c0). | FUN_0045a520, FUN_0045ae40, FUN_004571c0 | observed |
| Unit types: 0 Swordsmen, 1 Crossbowmen, 3 Knights, 5 Juggernaut, 6 Catapult, 7 Cannon, 8 Spies (2, 4 unused by training) | switch in FUN_00433192 + "Train five swordsmen…" strings in FUN_004393fe | observed (names), inferred (5 = juggernaut) |
| Training queue per county: 9 ints at 0x74f3e8 + county*0x24 | FUN_00433192, FUN_0043ebfb | observed |
| Army entry cell per (county, neighbour), stored [row, col] in the 256-cell grid: 0x74fc28 / 0x74fe68, index county*12+neighbour | literal init FUN_00424e61; base found by symmetry search; row/col order checked against geography | observed + inferred base |
| County adjacency: the council arrow flags 0x7516b8 (index from*12+to), 40 arrows = 20 pairs, each both ways. Every rule that needs a neighbour reads them: the Sultan's attacks (FUN_0043daaf, FUN_00425186), his garrisons (FUN_0043e597), retreats (FUN_00449017) and moves. The remake's `neighbours` are these arrows too; the entry table's stray Braila–Giurgiu pair (see "Missing army entry cells" below) is not one | FUN_004316e4, FUN_00425186, FUN_0043daaf, FUN_0043e597, FUN_00449017 | observed |
| Council movement arrows: y 0x7500e0, x 0x750320, dir 0x751468, flag 0x7516b8 (index from*12+to); arrow sprites COUNCIL.ART x 0x1c9..0x277 y 0x927/0x943 | FUN_004316e4 | observed |
| Council province map pieces: FUN_00421c60(1,0,dx,dy,0,y0,w,y1) per county, variants at x+0x89/+0x112/+0x19b | FUN_00415550 | observed; assembled map verified visually |
| Province map screen origin ≈ (243,24) | fitted so all 40 arrows lie on their two counties' border | inferred (fit) |
| Province minimaps 128×128 | rect table DAT_00750a38 in FUN_00431fc2 | observed |
| Main menu: bg rect 0x46b7a8, hover image rects 0x46fd30 (+16/item), disabled rects 0x46fda0, positions x 0x46fef0 / y 0x46ff10; Engage dialog rects 0x46fe80 | FUN_00420230 case 0 | observed |
| Buttons: FUN_0045db60(x, y, normal l,t,r,b, hover l,t,r,b, hotkey) — Options/Load OK/Cancel/Default | FUN_0041e350 | observed |
| Load/Save panel MENU.ART y 0x4c4..0x6a4, 8 slots at (0x163, 0x4f+41*i); "Save" title blit 0x1fd,0x2a3→(0x55,0x35); the EXE never autosaves (the remake's slot 0 autosave is a design choice, `CAMPAIGN_RULES.md`) | FUN_00420230 cases 3/4, FUN_0041f570 | observed |
| Options: 7 sliders ↔ DRACULA.CFG 7×u32 (the remake adds an Autosave switch, a design choice: `CAMPAIGN_RULES.md`, Saves and the autosave) | FUN_00420bf0, panel art | observed |
| Text is GDI text in ANTQUA.TTF (`Art\Antqua.ttf`) | FUN_0041b640 (TextOut wrapper), font path string 0x46fd00 | observed |
| Colour key differs per .ART palette (BATTLE idx 37, COUNCIL idx 11; RGB ≈ 0,252,192) | observed in data | observed |

Not recovered (design choices in the game, documented in code): AI behaviour, armament gating,
constructions/castles (BUILDING.MAP), random events (the text fragments exist at 0x48ee00..0x491200 but are spliced at runtime),
audio (.WG) and the Smacker intro.

# Text and the opening mission
| What | Source | Confidence |
|---|---|---|
| Fonts: CreateFontA("Book Antiqua", height 15) and height 13, weight 400 → CSS em = h·2048/2545 (ANTQUA.TTF upm 2048, winAscent+winDescent 2545) | FUN_0041d5b0 | observed |
| Text drawing: SetBkMode transparent, black TextOut at (+1,+1), then white TextOut at (x,y) | FUN_0041b640 | observed |
| Council panel origin (0xf,0x1e) and the five panel source rects (Training 0,0x4ba-0xfb,0x64a …) | FUN_00431fc2 call in FUN_00415550 | observed |
| Panel title "In <county>" at panel (0x69,0x32); help lines at screen (0x4d,0x17c)/(0x4d,0x18b); training rows 0x62+30i, stat columns 0x6a+17j | FUN_004393fe, FUN_00434725 | observed |
| Seal (end week) at (0x20c,0x160), normal/hover rects | FUN_0045db60 call in FUN_00415550 | observed |
| Unit buttons in COUNCIL.ART: row = unit type at y 1149+29k, normal x 542, pressed x 591 | art inspection | inferred (layout) |
| New game: current county = 3 (Fagaras), map loaded, player army = 7 FUN_00443f7f groups (types 0,0,1,1,3,5,5) at cell (0xb2,0xa4) | FUN_00415550, FUN_00415320 | observed (group size = one training batch is inferred) |
| New game stock: gold 0x5e8760 = 50, material 0x5e8768 = 10, food 0x5e8770 = 20, men 0x5e8778 = 50. Matched by the remake's `newGame`. | FUN_00416e10 | observed |
| All counties start Sultan-held (owner flag 1) and get garrisons; Fagaras 10 (+5 swordsmen, 5 knights), Rasova 400, others 100+rand(80) | FUN_004152d0, FUN_0041a110 | observed (scaling ÷6 in game = design) |
| Buildings per county: FUN_00448997(county, kind, style, pos) list; dest tile from 0x4710e0/0x47fd20[pos+(style+(kind+county*4)*0x2a)*0x1e]; template rect [x0,y0,x1,y1) from 0x46b1a0/0x46b248/0x46b2f0/0x46b398[kind*0x2a+style] | FUN_00414790, FUN_0040f1b0 | observed |
| BUILDING.MAP = 3 tile layers 128×128 (0x30000) + 3 cell layers 256×256 (0xc0000), column-major; variant 0 intact, 1 damaged, 2 ruined; cell 0x1000000 = not part of building (`MAP_FORMAT.md` has the full layout); walls 0xc0000 | FUN_0040f130, FUN_00412110 | observed; hit points per tile in `FUN_0040f8a0` (see `EXE_BATTLE_ENGINE.md`); the outline of a building is flood-filled from the template edge |

# Cursors
| Cursor | Source | Notes |
|---|---|---|
| Menus: MENU.ART (0x13b,0x1e0) 38×38 sword, drawn at mouse | FUN_00420b30 | observed |
| Council: COUNCIL.ART (0x208,0x1e0) 40×40 sword; (0x262,0x45a) 30×30 over a movement target; (0x25a,0x45a) 8×16 in the scroller | FUN_00440f44 | observed (only the sword is used in the game) |
| Battle: BATTLE.ART sword (0xf0,0xe60) 39×39; crossed swords (0xf0,0xfaa)-(0x10f,0xfcd) at mouse−(16,17); move box (0xf0,0xfcd)-(0x108,0xfe5) at mouse−12; scroll arrows (0xf0..0x116, 0xead..0xf8f) | FUN_00451fd0 | observed; which state triggers which is partly inferred |

# Corrections and battle UI
| What | Source | Confidence |
|---|---|---|
| **Correction:** the .MAP cell grid is column-major `cells[x*256+y]` like the tiles (it was first read as row-major, and a rendered overlay and the tests built on that reading still passed). Blocked-ness is 99% predictable from (tile, sub-cell) this way vs ~75% transposed; FUN_004222f0 indexes `x*0x100+y` | statistics over 5 maps + FUN_004222f0 | observed |
| Walkable = `(cell & 0x4ffff) == 0`: 0x40000 terrain/walls plus a 16-bit unit occupancy | FUN_004222f0, FUN_0044aa90 | observed |
| Unit footprint: types 0/1 one cell, types 3..7 a 2×2 block | FUN_00456510 | observed |
| Garrison split: ~40% in groups at county camp spots (FUN_00414db0 records), the rest stationed in buildings via FUN_004175d0(county, buildingIdx, n) → FUN_00417180(county, n, cellX, cellY, mode) | FUN_0041a110 | observed |
| FUN_00417180 mode: 0 swordsmen×5, 1 crossbowmen×5, 2 random sword/crossbow ×5, 3 knights×3, 4+ mixes | FUN_00417180 | observed |
| Tower posts: kind 0 at (x*2+2, y*2+3) mode 2; kind 1 at (x*2+3, y*2+3) mode 1 | FUN_004175d0 | observed |
| Fagaras opening garrison: building 0 (stronghold) 15 men (mode-2 style mix), building 3 (kind-1 tower) 5 crossbowmen | FUN_0041a110 special case | observed (the first reading, "15 swordsmen + 5 knights", was wrong) |
| Battle side panel BATTLE.ART (0,0xe60)-(0xa0,0x1040); minimap hole ~(18,18) 124×124 (atlas packs other sprites into it, minimap is drawn on top) | art + FUN_0045db60 calls | observed/inferred |
| Order buttons W A S G P F L M C N B (hotkeys in FUN_0045db60), 40×40 normal x 0xa0 / hover x 0xc8, y 0xe60+40i; meanings from help strings 0x46da7c..0x46dbf8 | battle setup + strings | observed |
| "Council" button (0x27,0x136) rects (0x166,0xe60)-(0x1b8,0xe82)/(0x166,0xe82)-(0x1b8,0xea4). Drawn and clickable only while 0x58fcd8 is 1: looking around a county of ours from the council (FUN_004496c9: I on the selected county, or a second click on the same county within 500 ms, FUN_004405d5, not after a click that sent troops; hovering a county of ours writes "Double click to visit" on the help's second line, FUN_004407bf), with no battle; it goes back to the council without asking. That flag also turns off the check for the end of a battle (FUN_004543e0) and is 0 in every battle | battle setup, 0x44fb81, 0x44c0b4 | observed |
| "Leave? Y/N" plate BATTLE.ART (320,3747) 119×52, drawn at (320,215): opened by the Leave order when a neighbouring county is ours; the battle stands still and only Y and N are polled, N waits for the key to be released. Esc for no is ours (design) | 0x44cdee, 0x44f9e7, rect pointer 0x492250 | observed |
| Leaving a battle (Y): each of our living units falls with chance ((0.5 while fighting, state 2 or 6) + distance / 512) * enemies / all living units; the distance is the larger axis, in cells, to the cell the attackers came in by (0x59fce8 / 0x59fd18). Then the battle is lost at once and the survivors move to the county they came from (0x59fd48), or, if that is the Sultan's, to the first neighbouring county of ours | FUN_004544a0, FUN_00449017, FUN_0043c9b0 | observed; state 2 = fighting inferred |
| Flee order (F): the selected units run, except guards (+5), and stay on the field. The goal is away from the summed offsets of the enemies within 2 * sight + 2 cells: 2 + rand(10) cells with fewer than 5 of them, 5 + rand(15) with fewer than 10, else 10 + rand(20), rolled per axis; no enemy, no run | 0x44cdae, FUN_0045c3b0, FUN_0045c400 | observed |
| Esc in a battle: the main menu, with Continue going back to the battle (0x46ff58 = 2). The battle input checks Esc every frame whatever the battle, the opening one at Fagaras included, so Esc never loses or leaves a battle. It ends the battle loop (battle object +4 = 0), fades out, keeps the camera for the county (0x4921b8 / 0x4921e8) and sets game mode 0. The main menu's Continue (FUN_0041e610 case 0, FUN_0041f180) sets the mode back to 0x46ff58; FUN_0044b140 then re-enters the battle through FUN_0044a4e0, which keeps every unit where it was and only rebuilds the occupancy grid, so the battle goes on as it was | FUN_0044ba30 at 0x44d441, FUN_0041e610, FUN_0041f180, FUN_00415d30, FUN_0044b140, FUN_0044a4e0 | observed |
| Esc does not reach the battle input while: the PAUSE key holds the battle (the window procedure toggles game mode 2 and 3 on VK_PAUSE, 0x41d409; in mode 3 the main loop FUN_00415d30 only draws the pause plate and keys go to the cheat buffer, where Esc clears it); the leave question is open (only Y and N are polled; after N a held Esc is waited out, 0x44fa6f); the F1 help is open (Esc, Enter or a click closes it instead, 0x44ba77) | 0x41d409, FUN_00415d30, FUN_0044f530, FUN_0044ba30 | observed |
| The 50 frames from the last unit's fall to the end of the battle (FUN_004543e0 sets 0x7a0ee4 = 0x32; the hit routine FUN_0045b4d0 runs that check at once when a unit dies) count down once per battle frame (FUN_0044f530), so they stand still behind the main menu and in the PAUSE key's pause. Continue re-enters the battle through FUN_0044a4e0, which runs the check again: the 50 frames start over. The remake counts them in game time (`end-countdown.ts`) | FUN_004543e0, FUN_0044f530, FUN_0044a4e0 | observed |
| Intro audio needs a user gesture in browsers → click-to-begin gate (design) | — | design |

# Shadow of war (fog)
| What | Source | Confidence |
|---|---|---|
| Per-county 130×130 byte grid at DAT_007564d3, index (x + county·0x82)·0x82 + y, tile resolution | FUN_00454f20, FUN_00411500 | observed |
| Values: 2 = unexplored (nothing drawn), 1 = land known (enemy sprites hidden; enemy dots on the minimap by the rule below), 0 = in sight now | unit draw checks in FUN_00454f20 | observed |
| Kept per county for the whole campaign: all twelve grids are 2 at start-up (the battle object's constructor FUN_0044a120, reached once through the static initialiser at 0x414650: 0x02020202 while the fog option DAT_00492240 is on, which is 1 in `.data` and never written) and for a new game (FUN_00416e10), and saved with the game (FUN_00416230, FUN_00416880, 12 × 0x4204 bytes). Set to all 1: our own county at the start of each battle there (FUN_0044a4e0), a county we win (FUN_00449017) and the spies' map report (FUN_004493fc). Nothing else resets them but a lost game (FUN_00449017 sets all to 2), so land seen in an earlier battle stays known. The remake keeps the same per county as `CountyState.fog` (`known-land.ts`), in runs of fog levels: what a battle leaves, with the land in sight turned to known land, the same three ways to all known and the same resets | FUN_0044a120, FUN_00416e10, FUN_0044a4e0, FUN_00449017, FUN_004493fc | observed |
| Reveal: FUN_00450fa0(cellX, cellY, r) clears tiles to 0. Two radii per unit: the sight is `stats.sight` (0x492560 table; 7 with SHATTERTHEFOG), +2 on a 0x100000 cell (FUN_004571c0 at 0x4572f5); the explore ring (FUN_00450560) is sight + 1, +2 for crossbowmen/knights (types 1, 3), +4 for catapult/cannon (types 6, 7), and only turns tiles from 2 to 1, never touching tiles in sight. Re-fogged every battle tick: FUN_00450510 (FUN_0044b140 → FUN_0044f530) first turns every 0 into 1, then each of our units clears its sight again (FUN_004571c0), so 0 is what our units see this tick. **Correction:** this row first said tiles are never re-fogged | FUN_00450fa0, FUN_00450560, FUN_00450510, FUN_004571c0 | observed (circle vs rounded-square shape inferred) |
| Draw order of a battle frame (FUN_0044f530 → FUN_0044ede0): panel (FUN_0044fb00), minimap (FUN_0044fc40), map tiles with the castle's (FUN_0044fe00), then the fog (FUN_00451de0); only after it the fade and reveal (FUN_00450510, FUN_004571c0), bodies (FUN_004559b0(0), only on fog 0), units (FUN_00454f20: none on fog 2, no enemy on fog 1, the sprite only on fog 0), the castle parts over the units (FUN_004118e0, a part only where its tile is fog 0, FUN_00411500) and shots (FUN_00455c10). So the fog lies under every sprite | FUN_0044f530, FUN_0044ede0, FUN_004559b0, FUN_00454f20, FUN_00411500 | observed |
| Fog per tile in view (FUN_00451de0, 0x451de0): 0 → the shade piece FUN_00451960(x, y, 0, 0), then the black piece FUN_00451960(x, y, 1, 2); 1 → shade piece 4 (the whole tile, 0x7a0a10), then the same black piece; 2 → a solid 40×40 fill in RGB(0,0,0) (FUN_0041be50 with DAT_005ea720 = FUN_0041c290(0,0,0), set in FUN_0041d150). Piece 13 draws nothing. Pieces are masked blits (FUN_0041bb70). FUN_004530c0 does the same for the part-tiles at the view's edges while scrolling. The remake: `fogTilePieces` in `src/game/battle/fog-art.ts`, drawn by the chunked fog layer (`src/engine/render/fog-layer.ts`) | FUN_00451de0, FUN_0041be50, FUN_004530c0 | observed |
| Choosing a piece: FUN_00451960(x, y, mode, value) (0x451960, jump tables 0x451cdc, 0x451cf8, 0x451d18) looks at the 8 neighbours; one counts when fog ≠ value (mode 0) or fog = value (mode 1). Bits: NW 0x1, N 0x2, NE 0x4, W 0x8, E 0x20, SW 0x40, S 0x80, SE 0x100 (N is (x, y−1)). Stage 1, from the four sides: 0x2→1, 0x8→3, 0xa→0, 0x20→5, 0x22→2, 0x2a→4, 0x80→7, 0x88→6, 0xa0→8, else 13 (so N+S, W+E, all four, and three sides with S give none). Stage 2, from all eight, these exact sets replace it: 0x1→12, 0x4→11, 0xc/0x42/0x46/0x4c→0, 0x21/0x102/0x103/0x121→2, 0x40→10, 0x44→14, 0x60/0x64/0x84/0xc4→8, 0x81/0x108/0x109/0x181→6, 0x100→9, 0x101→15 (Ghidra prints the case label for 6 twice; the disassembly settles it). `fogEdgePiece` | FUN_00451960 | observed |
| The pieces (RECT tables at the end of FUN_00415550), all 40×40 in BATTLE.ART: 0–8 a 3×3 grid (col + 3·row: NW corner, N, NE, W, whole tile, E, SW, S, SE) at (440 + 40·col, top + 40·row); 9, 10 at (560 / 600, top); 11, 12 at (560 / 600, top + 40); 14, 15 at (560 / 600, top + 80); 13 has none. The shade table 0x7a09d0 has top 3800: a checker of RGB(9,5,4) on every other pixel (piece 4: 800 of 1600 pixels), with quarter-circle edges. The black table 0x787f00 has top 3680: the same shapes, solid. Tiles are 40 px, so the checker lines up across tiles | FUN_00415550, `battle-0.png` | observed |
| The border: tile (0, 0) is at grid (1, 1) (0x7564d3 − 0x756450 = 0x83), so FUN_00451960 reads a one-tile border round the map. Only the full fills write it (all 2 at start-up and after a lost game; all 1, the whole 0x4204 bytes, in FUN_0044a4e0, FUN_00449017, FUN_004493fc). The reveal FUN_00450fa0 clamps to grid indices 1..0x80 and `LETTHEREBELIGHT` zeroes only the inner 128×128, so the border keeps the last fill: in a county never filled, explored edge tiles get black edges along the map's edge. `fogBorder` | FUN_00450fa0, FUN_0044a4e0, FUN_00449017, FUN_004493fc | observed |
| Battle minimap: one pixel per tile (two cells), the palette byte `MiniMap.wg[tile * 3 + fog]` (FUN_0044fc40; `Art\MiniMap.wg`, read into battle object+0x16738 by FUN_0044a410, is 4896 bytes = 1632 map tiles × 3 fog levels). The tile comes from the battle's own tile array, as FUN_0044fe00 draws it, so the castle shows. Decoded against the BATTLE.ART palette for all 1632 tiles: fog 2 is palette 0 (black); fog 1 is the palette colour nearest half of fog 0 (luminance ratio median 0.50, 10th–90th percentile 0.46–0.55; 4 tiles have fog 1 = fog 0); the fog-0 colours give the same picture as the COUNCIL.ART county minimap (mean difference about 11 per channel). The remake darkens that council minimap with black at alpha 255 and 128 (`fogPixels`). Unit dots come from FUN_00454f20: none on fog 2; an enemy on fog 1 gets its dot only in a county of ours or one where our spy level (0x6f1040) is 3 or more. Details in `CAMPAIGN_RULES.md` (Spies) | FUN_0044fc40, FUN_00454f20 | observed |

# Building cells, battle cursors, menu
| What | Source | Confidence |
|---|---|---|
| Building cell flags: 0xc0000 wall, 0x100000 tower inside, 0x80000 alone = doorway (the black hole at a tower's bottom-left), reachable only diagonally | BUILDING.MAP data for the Fagaras towers | observed (doorway meaning inferred from layout) |
| Castle parts over the units: after the units, every building draws masked BATTLE.ART tiles again: the wall over each gate (0x140,0xed8; 0x28 lower when damaged) and the tower battlements a unit passes under, at fixed tile offsets per kind and style. Only on seen tiles, and not where the tile is ruined. The art lines up with the BUILDING.MAP tiles under it. Nothing covers units behind a tower: the blocked cells keep them clear of it. | FUN_004118e0, FUN_00411500; offsets in the constructor up to 0x40f85b | observed |
| Castle houses: after placing a castle the EXE calls FUN_00411e90(x0, y0, x1, y1, door side, door offset, closed) for each house in the courtyard. It copies that rectangle of BUILDING.MAP tiles, in tiles from the building's origin, from variant 1 (the house with its roof) when closed, or variant 0 (open, floor and walls) when open. The rectangles are literal arguments: 1, 2, 3 houses for fortification styles 0-2, and 4, 7, 13 for stronghold styles 0-2 and again for 3-5 → `HOUSES` in `src/game/formats/houses.ts` | FUN_00412110 (the last house of most styles goes through variables to the call after the switch), FUN_00411e90 | observed |
| Houses of fortification styles 3-5: their templates have 1, 2, 3 houses, but FUN_00412110 and FUN_00412780 have no calls for them. The rectangles are where variant 1 holds tile for tile the same roofs as the other styles; every roof in every template lies in a rectangle of the table | BUILDING.MAP | derived |
| House walls: a BUILDING.MAP cell that is exactly 0x800000 is a wall of a house. FUN_00411e90 writes every cell of a house rectangle: 0x1040000 (blocked, plus the 0x1000000 bit, which only the template uses to mean "outside the building"; no 0x80000, so no cover for shooters) where the template cell is 0x800000, and 0 elsewhere. A closed house copies the cells of variant 1, in which the whole house (70 of the 96 cells of the smallest one) is 0x800000, and its door is the only open cell; opening it (FUN_00412780) rewrites the rectangle from variant 0, which has only the walls (22 cells, the door gap two cells wide). Variant 2 has none. In the remake `applyBuildings` turns the cells into `CELL_BLOCKED` (`CELL_HOUSE_WALL`) for fortification styles 3-5 too, and takes the cells of a house in a damaged castle from variant 0 like its tiles, since the roofs are only drawn: units walk in through the door and never through the walls. Walls per style (variant 0): fortification 0/3 22, 1/4 36, 2/5 74; stronghold 0/3 88, 1/4 185, 2/5 339. All of them lie in the `HOUSES` rectangles. `findGates` still reads the template, so houses are no gates | FUN_00411e90, FUN_00412110, FUN_00412780 | original: observed; remake: styles 3-5 and the choice of variant 0 are design |
| Opening a house: one of the player's units at its door opens it (FUN_004571c0 → FUN_00412780), and it stays open. In the remake the roof comes off while the mouse is over the house or one of the player's living units is inside, and returns afterwards. It is drawn over the units, and nobody under it shows. It changes only the looks, not where units walk. Houses have no hit points: they keep their roofs when the castle around them is a ruin | FUN_004571c0, FUN_00412780 | original: observed; remake: design |
| Battle cursors: pointing sword (0xf0,0xf8f) 27×27 = attack; red X (0xf0,0xfaa)-(0x10f,0xfcd) = can't go there | FUN_00451fd0 branches | inferred mapping |
| Main menu: item chosen by horizontal band (FUN_0041e610); images: hover 0x46fd30 (x+0), pressed 0x46fe10 (x+194, drawn on click), disabled 0x46fda0 (x+388) | FUN_0041e610, FUN_00420230 | observed |

# Audio
| What | Source | Confidence |
|---|---|---|
| AUDIO/{BATTLE,COUNCIL,EXTRAS}/NN.WG = RIFF WAV PCM 16-bit mono (22050 or 16000 Hz) | file headers | observed |
| Sound id = load order in FUN_00424400 (93 entries: Council 00–13,16–41,14,15 then Battle in a shuffled order) → `sound-ids.json` (`scripts/assets/exe/sound-ids.ts`) | FUN_00424400 | observed |
| Play: FUN_00424b90(id) plain, FUN_00424dd0(id) council voice, FUN_00424ca0/FUN_00424bb0(id, x, y) positioned on the battle map | callers | observed |
| Menu: 0x39 hover (FUN_0041e610), 0x3c back, 0x53 click, 0x3a continue, 0x3b new game | FUN_0041e610, FUN_004209d0, FUN_00420a40 | observed (labels inferred from call sites) |
| Council: 0x29 buttons, 0x14 end of week (FUN_0043ebfb); training voices 0x21/0x1d/0x1e/7/4/3/0x1f per kind, cancel 0x20 or 8 | FUN_00433192 | observed |
| Battle: melee random 0x39–0x3e (FUN_00459ee0); fire 0x2b/0x2c crossbow, 0x42 catapult (Battle/29, a wooden thud; the Dutch disc's file is a voice line, see `ENGLISH_ONLY_AUDIO` in `build-assets.ts`), 0x2a cannon (0x48 when it blows itself up, 1 shot in 1000), 0x4a juggernaut (FUN_0045a520); order acknowledgements: one unit selected → per-type voice positioned (FUN_00459970), several → random of 15 (FUN_0044b730), both only from the order handlers FUN_0044b430/FUN_0044b830 (first misread as death cries; no death sound was found); 0x38 building hit, 0x56 building tile collapses, 0x49 juggernaut through a gate, 0x3f gate | as listed | observed |
| Music = CD audio via MCI, tracks 2–8: menu 2 (FUN_00423ae0, at start-up and back from the credits); council 5, 6 or 8 (FUN_00423b10: each time the council opens, FUN_0043c9b0, the next of 5→6→8, starting with 5); battle by county (FUN_00423bb0): Braila/Fagaras/Rasova 3, Brasov/Cuerta/Giurgiu/Snagov 4, others 2; credits 7 (FUN_00423c60, whose only caller is the main menu's Credits item, FUN_0041e610 case 5). When a track ends (MM_MCINOTIFY, not aborted) the window procedure replays the current one (0x41d317, jump table 0x41d580), except track 7: the credits music plays once | MCI strings + functions, 0x41d317 | observed. Tracks are not in the data files. |

## Unit stances (C / N / B)
- Unit struct field +0x14: 0 coward, 1 normal, 2 berserk. Set for every selected unit by FUN_0044ba30 button cases 8/9/10 (hotkeys C/N/B from FUN_00415550).
- FUN_0045b4d0 (unit hit): berserk takes 2 more damage (armour -2). The hit unit reacts only to an enemy **crossbowman** (attacker type 1), and only when it is not selected and is idle or in state 3, 4 or 6 (not walking): a coward (or an idle juggernaut, type 5) runs to the mirrored point away from the attacker (FUN_004593f0, "Yeah, let's RUUUN!!"); other stances attack the attacker's cell (FUN_00459c80, "I'm gonna kick your ass!"). Melee, catapult and cannon hits assign no target. Before the damage, when the attacker is a crossbowman, catapult or cannon (types 1, 6, 7), every unselected, idle friendly unit in the 3x3 cells around the victim joins in: a coward runs ("You're on your own"), the others attack the attacker's cell ("I'll defend you"). Enemy units (owner 1) react only when the owner flag of the battle's county (0x6f0fe4[0x5e87bc * 0x1f5f]) is 1, i.e. (inferred) when they defend a county of their own. After every hit, below 75% health (coward) or 25% (normal) the unit breaks (FUN_0045c3b0); berserk never does. The Dutch build's damage routine (0x45ba10) does the same; its hit-unit reaction is a split-off tail at 0x45c489 that calls 0x45a1c0.
- FUN_00459ee0 (attack): berserk rolls +2 damage in melee.
- FUN_00456df0 (target scan): every stance looks for enemies the same way. A unit looks when (index + frame counter 0x7a0ad4) & 15 == 0, i.e. once every 16 frames, unless it is dead (state 5), moving (1) or in state 2, is a juggernaut (type 5), or is running order byte 0x0c. It attacks (order 9) the nearest enemy by Chebyshev cell distance within 2 * sight + 2 cells (player) or 2 * sight + 4 (enemy), 4 more on a 0x100000 cell; sight is 0x492560[type * 2 + level]. A **selected** unit (+0x16c) not in state 4 skips this scan and instead attacks an enemy in a cell next to it, checked every frame while it is in state 0 or 6. No stance ever gives up a chase because of distance (see Chasing in EXE_BATTLE_ENGINE.md); the remake's chase limit per stance is its own and listed in DIFFERENCES.md.

| Garrison camp spots: FUN_00414db0, per-county records of 0x150 at 0x5e7740 (4 group counts at +0..+0xc; x at +0x10+g*0x28+i*4, y at +0xb0+g*0x28+i*4, 256-cell grid); all 49 spots are open ground on their county map | FUN_00414db0 | observed; the four groups are camp classes weighing 1, 2, 4 and 6 in a garrison (FUN_0041a110) |
| Entry table: Tirgo from Snagov (index 142, 0x74fe60) was lost by an off-by-two base check in the extractor. The table is read as [to*12 + from] (FUN_004487a5, FUN_004415b1). Braila←Giurgiu and Giurgiu←Ostrov have no entry; see "Missing army entry cells" below | FUN_00424e61 | observed |
| Castle courtyards are walled shut in BUILDING.MAP variant 0; the gate gap only exists in variant 1 (damaged), and the in-game help (0x46d800 strings) says gates open by clicking them: own gates with nothing selected, enemy gates with a juggernaut selected. Gates = runs of ≤4 wall cells that variant 0 shuts and variant 1 opens (findGates); every stronghold and fortification has one | BUILDING.MAP | observed / design |
| Architectures: tables 0x46b1a0/0x46b248/0x46b2f0/0x46b398 indexed kind*0x2a+style give 42 bridge pieces (kind 0, wooden and stone), 3 towers, 6 strongholds, 6 fortifications → gamedata `styles` | FUN_00414790 tables | observed |
| Constructions tab: Repair / Upgrade / Build mode buttons (in_ECX[0x193]), kind buttons bridge/tower/fortification/stronghold (DAT_0046b7dc 1..4), "Select different architectures" (1 or 3, 1, 3, 6 buttons), preview box (0xa1,0x101)-(0xef,0x14f), minimap at (0x6f,0x52); enemy county: "Conquer this province first" unless spy level 0x6f1040 ≥ 4 ("Our spies report") | FUN_004393fe, FUN_004375fe | observed; the income effect is in its own row below |
| Constructions minimap: every building is a small COUNCIL.ART picture, from rect table 0x751210 (plain) or 0x74f800 (lit), indexed kind*6+style; bridges use 0 (flat, pieces 20+) or 1 (upright), towers are drawn 2 left and 1 up. Lit: damaged buildings in repair mode, castles that can become the selected architecture in upgrade mode (drawn as that architecture; it keeps lighting while a job runs, mode 1 has no job check), free sites of the selected architecture in build mode, or only the one being built | FUN_004251a9, FUN_00431fc2 | observed |
| Building sites: count per architecture 0x470900[style+(kind+county*4)*0x2a], tiles in 0x4710e0/0x47fd20 → gamedata `sites`. A bridge site is taken by a bridge on the same tile; otherwise a site number is taken by any building of that kind, fortifications and strongholds together. Bridge button 1 offers pieces 0..6 and 20..25, 2 pieces 7..10, 17..19, 26..29 and 38..40, 3 the rest; the tower button all three styles | FUN_0042f249 mode 2 | observed |
| Repair: only buildings whose damage counter (building record `0x5e9c70[county] + i*0x27d0`, +0x27c8) is not 0 light up and can be clicked. The damaged share is the counter over the building's strength, the int at 0x48e990[kind*6+style], or 1.0 when the strength is under 1 (bridges and towers). Gold, material and weeks are each share × the build price (0x750f70, 0x6f0d20, 0x74f988, indexed kind*0x2a+style) × 1.1 (the double 0x469198), truncated by `__ftol`, and 1 when that gives 1 or less; they go into 0x752078, 0x7520a8 and 0x752048, the building into 0x7520d8. The share is not capped, so a building hit for more than its strength costs more than 1.1 times its price. The end of the week counts it like other work and, once the counter is over the weeks, calls FUN_00413920: every tile back to full hit points (FUN_0040f8a0), the counter and the broken-gate flags (+0x2754) to 0. Strength: bridges and towers 0; fortification styles 0..2 14280, 19635, 24735 (255 hit points for each of their 56, 77 and 97 wall, tower and gate tiles); stronghold styles 0..2 41310, 60945, 112455 (162, 239 and 441 tiles' worth, a few fewer than the remake finds in BUILDING.MAP); styles 3..5 of both repeat 0..2 | FUN_0042f249 mode 0 (0x42f3a3..0x42f5c9), FUN_0043ebfb, FUN_00413920 | observed |
| Building damage: FUN_00410eb0, the siege hit on a tile (called from FUN_00455c10 for the juggernaut, catapult and cannon wherever the building map 0x4c7758 marks the tile as a building's), adds the hit's whole damage to the counter (+0x27c8, int 0x9f2 of the record), whatever the tile had left. Only standing wall, tower and gate tiles are marked (FUN_00412110 skips tiles at 0 hit points), and redrawing a tile that is down to 0 or less clears its mark (FUN_00410ba0), so a destroyed tile takes no more hits. The tiles knocked down to 180 around a destroyed one add nothing. On a gate (see `EXE_BATTLE_ENGINE.md`, walls, towers and gates) a hit on an end of the wall over the doors strikes its middle by a call of its own, which counts; the doors taking the hit door's hit points and the rest of a broken gate falling add nothing. **Correction:** this row first had the door sharing counted. Nothing else writes the counter but the constructor FUN_0040f1b0 (0), the record copy FUN_00412f80, the save FUN_004130c0 / FUN_004134c0 and the repair FUN_00413920 (0). The save also keeps each building's 50×50 tile hit points (+0x30, 10000 bytes), so the counter and the broken walls stay from one battle to the next until repaired. An upgrade (FUN_00413940) rebuilds the record through FUN_0040f1b0, which zeroes the counter and puts the hit points back; FUN_0042f249 mode 1 does not look at the damage, so a damaged castle can be upgraded | FUN_00410eb0, FUN_00455c10, FUN_004130c0, FUN_00413940, FUN_0040f1b0 | observed |
| Upgrade: pick the target architecture (kind 0x751460, style 0x7516a8), then click a castle (kind above 1) whose gold price 0x750f70[kind*0x2a+style] is below the target's, of an earlier style of the same kind or a fortification for a stronghold, and whose site number (record +0x10) is below the target's site count (0x470900[county*0xa8 + kind*0x2a + style]); it moves to the target's tile for that site. Cost (0x42f850..0x42f95c): for each of gold 0x750f70, material 0x6f0d20 and weeks 0x74f988, the target's price minus the castle's, times 1.25 (the double 0x4691a0), truncated toward zero by `__ftol` (0x45f350 sets the rounding to chop); stored in 0x752138, 0x752168 and 0x752108, the target in 0x48ea68 / 0x751fe0 and the site in 0x752198. Only the gold must go up, so stronghold 1 to 4 costs 250 gold, -93 material, 2 weeks and 3 to 4 costs 500, -18, 6: FUN_00433843(1) checks the treasury against the cost and subtracts it, so these pay material out, and a cancel in the first week (FUN_0043579b) adds the cost back. FUN_00433843 sets the counter 0x751394 + county*12 to 1, each end of the week (FUN_0043ebfb) adds 1, and once it is over 0x752108 FUN_00413940 rebuilds the castle as the target, so an upgrade of W weeks stands after the W-th end of the week. The help line says "Click to upgrade" and the three cost numbers show under the gold, wood and time icons (FUN_004393fe case 2), in the 13-pixel font (0x5ea528) when one of them is 100 or more and the 15-pixel one (0x5ea728) otherwise | FUN_0042f249 mode 1, FUN_00433843, FUN_0043ebfb, FUN_00413940, FUN_004393fe | observed; a damaged castle can be upgraded too, which clears its damage (see building damage) |
| Constructions buttons and preview: the current mode's button is not drawn (the parchment has its name faded); preview pictures 78x78 at 0x6f08a0 (3 bridges, tower, 3 fortifications, 6 strongholds); none in repair mode or while work is under way | FUN_004375fe, FUN_00431fc2 | observed |
| Information tab: own county (owner flag 0) "About <county>" at panel (0x69,0x32), the four weekly yields centred at *screen* (0x5d/0x8c/0xbd/0xee, 0xa8) under the panel's ore, wood, grain and peasant pictures, the garrison counted by kind (kinds 0..8, zero counts skipped) as icons at panel (0x48 + col·0x2a, 0xa4 + row·0x2f), 4 a row, and the buildings counted by kind (0..3) in one row at y 0x118, each count centred at icon + (0xc, 0x20). Another county by spy level 0x6f1040: 0 "Send a spy first" and the portcullis (0,0xb6c)-(0xb9,0xc6e) at panel (0x38,0x50); 1 "Our spies report" and the yields, "This is not known, yet..." centred at (0x96,0xa5) and (0x96,0x118); 2 also the troops, read from the Sultan's unit list (count 0x6f4ec8, kinds 0x6f4ecc, next to ours at 0x6f1044/0x6f1048 in the 0x1f5f-int county record); 3 and 4 also the buildings. Help hotspots: the four pictures ("… produced per week in Province"), the troops box ("Shows all your / his troops in province"), the buildings box | FUN_00437d89, FUN_004393fe case 3, FUN_0041b8b0 (text centred on x and y) | observed |
| Council icon table 0x750960 (0x10 bytes a rect, 0x1a square): unit kinds 0, 1, 3, 4 at x 0x1f6 and 5..8 at x 0x210, rows y 0x7a2 + 0x1a·n; kind 2 has no entry; buildings 0..3 as entries 9..12 at (0x1c9 + 0x1a·k, 0x80a). Each matches the kind's training button picture (8 is the spy's mask; 4, which no training row offers, is a helmeted face) | FUN_00431fc2, art inspection | observed |
| Weekly events: ~30 texts at 0x48ee00..0x491200 (disease, rebellion, wells, shipwreck, duel, desertion, weather delay, theft, ale, brawl, sickness, practice accident, burnt grain, saboteurs, explosives, taxes, collapse, gunpowder; treasure, grain, cannons, catapults, iron, turned spy, building completed, surgeons, free tower, happy farmers, defectors; desertion for food; spies caught / reporting resources, army, buildings, map) | strings, FUN_0042713f | observed texts; trigger rates and effects are in campaign/events.ts; how the messages are queued, drawn and their sentences put together is in `CAMPAIGN_RULES.md` (Event messages) |
| Help text: veterans (white light, better fighters), mind light (red/blue/yellow), badly hurt units walk slowly, gates by click / juggernaut, council keys (arrows, I, A/Z, Tab, 1..5, Enter, N, S C K J T N P, CTRL+1..5 graphs) | 0x46d800 strings | observed |
| Veterans: unit+8 goes up by one for every melee blow and every bolt; once it is above 15 the attack roll (before defence) is multiplied by 1.25 (double at 0x469240) and truncated. Juggernaut, catapult and cannon shots do not count. Ported in `damage` (`src/game/battle/unit-rules.ts`) and `isVeteran` (`src/game/battle/veterans.ts`) | FUN_00459ee0, FUN_00455c10 | observed |
| Income of a finished new building: all four weekly incomes of its county (the tables 0x46ffc8, 0x46fff8, 0x470028, 0x470058) are multiplied by the factor 0x48e9f0, 0.5 (0x4691d8) is added and `__ftol` truncates, so the result is rounded to the nearest. Fortification (kind 2) styles 0..2: 1.05, 1.07, 1.1; stronghold (kind 3) styles 0..5: 1.2, 1.32, 1.4, 1.25, 1.35, 1.45. Bridges, towers and the other fortification styles have no factor of their own: the factor is set to 1.0 once a week, before the counties, and not reset between them, so a bridge or tower finished the same week in a later county than a new castle gets the castle's factor. The FPU runs at double precision (the CRT start-up calls `_controlfp(_PC_53, _MCW_PC)` at 0x461cb0, and the game uses no Direct3D), so JavaScript doubles give the same results. Upgrades (FUN_00413940) and repairs (FUN_00413920) do not touch income. **Correction:** this row first read the result as truncated, without the 0.5 | FUN_0043ebfb (0x43f22a..0x43f2e1) | observed |
| "Building completed!" (message 0x29, FUN_00433de7(0x29, county, kind)) is only queued for a new fortification or stronghold; its text has bridge and tower cases, but no call passes them. Finished bridges, towers, upgrades and repairs send no message | FUN_0043ebfb, FUN_0042713f case 0x29 | observed |
| Credits: menu item 5 → state 1 (FUN_0041e610 case 5, FUN_0041fd50 exit); FUN_00420230 draws CREDITS.ART (0,0,640,480) then FUN_0041b14a scrolls 0xc2 lines (pointers 0x46b978, null = blank) at x 30, 1 px per >35 ms (timeGetTime), line height 22 (0x46b96c), clipped to y 25..455; exits at line 0xc3 or on click/Space/Enter/Esc; CD track 7 | FUN_0041b14a, FUN_0041af04 | observed |
| Credits font: FUN_0041a7a0 mode 1 builds glyph rects from CREDITS.ART y 480 (glyphs 1..29) and y 502 (30..78, then +8 px gap, 79..81), widths 0x46b918 (slot 0x51 = space set to 10 px at run time); FUN_0041a99c maps A-Z→1.., a-z→30.., 0-9→59.., punctuation/åäö to fixed slots, anything else → 0x51 | FUN_0041a7a0, FUN_0041a99c | observed |
| Units in a building (cell flag 0x100000): target scan radius +4 cells for every unit (sight*2+6 / +8 instead of +2 / +4), fog sight +2; a crossbowman (type 1) there shoots 4 cells further at a target that is not on a 0x100000 cell; ranged shooters NOT in a building whose cell line to the target crosses a 0x80000 (wall) cell have accuracy halved. **Correction:** this row first read the scan bonus as firing reach for shooters | FUN_00456df0, FUN_004571c0, FUN_0045a520 | observed |
| Cinematics: FUN_00423460 plays Cinema\{Intro,Strong,Tower,Flag,Hang,End,Logo}.cin by index 0..6 (game mode 4). Logo (6) once per launch before the menu/intro (FUN_0041e350, DAT_0046ff64); after a battle FUN_00449017 plays 1 + lost (county was ours: Strong kept / Tower lost) or 3 + lost (county was the Sultan's: Flag taken / Hang failed); there is no result screen: 50 frames after the last unit falls (0x45448d), or at once after a retreat, the film starts, and the council follows it; game over (no armies) plays Hang; victory (no Sultan county, FUN_0043ebfb) plays End. The English CD only ships INTRO.CIN; the Dutch release has all seven (converted from CINEMA_DIR) | FUN_00423460, FUN_00449017, FUN_0043ebfb, FUN_0041e350 | observed |
| CD music: neither the English nor the Dutch rip contains the CD audio tracks (2..8) | file survey | observed |

# Open questions

Still unresolved after the passes above. Anything not listed here and not marked *observed* above is inferred or a design choice.

- **Not traced:** AI beyond the damage formula, target acquisition, retaliation and the siege AI's storming, tower siege and hunt (`EXE_BATTLE_ENGINE.md`)
  and the Sultan's attacks and garrisons (`CAMPAIGN_RULES.md`), and the Smacker cinematics' trigger conditions beyond
  `FUN_00449017`.
- **Unit type 4.** Its side-0 sprites (BATTLE.ART y 5952..6976) and its council icon (a helmeted face) exist, but no
  code makes one (see below), so what it was meant to be is unknown.
- **Sprite table entry 2.** The sprite tables hold three entries per type and state (`k = (3T+S)*3 + side`), but a
  unit's side is 0 or 1. Entry 2 is only set for types 5..7 (for 6 and 7 the same as the sides) and 9..11 (only
  state 1, the sole state those three have); what uses it, if anything, is not traced.
- **The Ostrov entry into Giurgiu.** Whether the Giurgiu entry recorded for Braila was meant for Ostrov (see below) is
  a guess; the EXE gives no way to tell.
- **Army records of units killed in battle.** Each county keeps a list of army records per side (ours at
  `0x6f1044` / `0x6f1048`, the Sultan's at `0x6f4ec8` / `0x6f4ecc`) next to its battle units (`0x5e87c8`). The end of
  a battle (`FUN_00449017` → `FUN_00448cbd`) drops only the dead battle units, and no code that removes army records
  after a battle was found: every reference to the two list counts is in a training, march, event, garrison, spy or
  council routine, and the two that remove a record together with its battle units (`FUN_0044828b`, `FUN_00449775`)
  have no callers. So how the lists lose the fallen, and whether the spy records his attacks leave in a county of ours
  (`CAMPAIGN_RULES.md`, Sultan attacks) ever go away after a battle we win, is not known.

## Help screen, F12 and menu keys (observed + verified)

- **Battle help** (`FUN_0044ba30`): F1 (VK 0x70), H (0x48, no Ctrl check) or a left click in the rect
  (15,430)-(145,465), not for a click while the click mode is 4 (Patrol). Hovering that rect shows the two status
  lines "Shows quickhelp." / "Click here for helpscreen." (`FUN_00450110`). The council has the same keys and a
  box at (0x47,0x17a)-(0xff,0x19f) (`FUN_0043cc3a`, `FUN_0043d78c`).
- **Drawing**: the menu picture (0x46b7a8, the full 640x480) under the credits bitmap font (`FUN_0041af04`): x 30,
  y 30, 22 px lines, 20 lines, clipped to y 25..455. Text tables: 0x46bc80 = 134 battle lines, 0x46be98 = 181
  council lines; blank lines are pointers to a zeroed buffer.
- **Scrolling** (`FUN_0044ba30`, `FUN_00449bfa`, `FUN_0041b290`, `FUN_0041b3ab`): a line plus a pixel offset;
  the speed moves by 3 a frame up to 25 and decays by 1; Home; End (offset 0x16, last line = count - 19);
  Space, PgDn and PgUp move 19 lines once a press. The position is kept for the session. Close: click, Enter or
  Esc, after the key is released (Esc does not open the menu while the help is up).
- **F12** (`FUN_00415d30` -> `FUN_0041c940`): writes `Screen<N>.tga` (8-bit, 640x480, the counter from 0), polled
  every loop in every mode.
- **Main menu keys** (`FUN_0041e610`): E, L, S, I, O, C and X only select items 0..6 (sound 0x3c). Up and
  Shift+Tab (0x3a), Down and Tab (0x3b) skip the disabled Load and Save; Home and End; Esc selects Exit; Space,
  Enter or a click activate the selected item (sound 0x53). A held arrow repeats every 200 ms. The Engage dialog
  (`FUN_0041fe40`) steps its 3 choices with arrows and Tab (0x39), Home, End; Esc is Cancel.
- **Panel keys** (`FUN_0045db60`, `FUN_0045dbe0`; only without Ctrl): Options OK = Enter, Cancel = Esc, Default
  = D; Load and Save OK = Enter, Cancel = Esc. Load and Save (`FUN_0041f1c0`, `FUN_0041f570`) also step the slot
  with Up, Down and Tab, Home and End, and on Load the digits 1..8.

## Resolved since

### Tile source rects (`FUN_0044a410`)
The table at battle object+0x10138 is filled once by `FUN_0044a410` (from `FUN_0044a4e0`): 1632 RECTs of 40×40 px,
16 a row, tile *i* at `((i%16)*40, floor(i/16)*40)`. This is the layout the remake already used (`tileSource` in
`src/game/formats/map.ts`), so nothing changes. The initialiser was missed before because it sits in the function
that also loads `Art\MiniMap.wg`, and the table is only ever written there (no other code holds the offset 0x10138).

### Cell flag `0x100000` (`FUN_00412110`, `FUN_0044a4e0`, `FUN_0044abc0`)
- **Not on county terrain.** None of the 12 county maps has it: their cells hold only `0x40000` (and `0x1000000` on
  Braila, Cuerta, Fagaras, Giurgiu and Tirgo). It reaches the battle grid only from BUILDING.MAP: `FUN_00412110` copies
  each building tile's cells from variant 0 (hit points 181 and up), 1 (1..180) or 2 (0 and below), and only variant 0
  has the flag (2313 cells in 126 areas: tower insides and walks along castle walls). A tile knocked down to 180 or
  less loses it.
- **Big units are kept off it when a battle starts.** `FUN_0044a4e0` checks every unit before the battle runs. A unit
  of 2×2 cells (types 3..7) stays only when its four cells hold just itself and none has `0x40000` or `0x100000`;
  otherwise `FUN_0044abc0` moves it to the nearest 2×2 block, searched in growing squares, whose four cells are free
  (`& 0x4ffff == 0`) and none has `0x100000`. A one-cell unit is moved (`FUN_0044aa90`) only when its cell is blocked
  or taken; it may start on a tower. Both searches try squares of side `2k` from `(x - k, y - k)`, k = 1..255, column
  by column (x outer, y inner), and take the first fit; the unit's own cells count as taken. The remake does the same
  after placing both armies (`settleStartSpots` in `battle/start-spots.ts`), in the order they were placed; where two
  units share a cell the later one keeps it (inferred: a unit's cells are marked as it is placed).
- Its other uses are listed above: the target scan, sight and crossbow reach (`FUN_00456df0`, `FUN_004571c0`,
  `FUN_0045a520`). `FUN_004580e0` also tests it when a one-cell unit's goal cell is taken (0x458828): on such a cell
  the goal moves to the cell beside it along x (x+1, else x-1) that holds no unit, elsewhere it may move by a random
  step of up to one cell each way.
- **`0x1000000` stops shots.** Besides marking "not part of the building" in the BUILDING.MAP template
  (`FUN_00412110`, the only other test of this bit), it is tested on the battle grid by the shooters' routine
  `FUN_0045a520` (`test byte [cell+3], 1` at 0x45a8dc): before firing, it steps from the shooter's cell towards the
  target's (diagonally first, the shooter's own cell tested, the target's not), and on a cell with this bit the
  shooter does not fire but walks to the target's cell (state 6, `FUN_004593f0`). The test runs only once the shooter
  is within reach and reloaded, and it has no exception for a unit on guard (`+5`). House walls carry it
  (`FUN_00411e90` writes 0x1040000), and so do the cells some county maps mark with it (59 on Fagaras). The remake
  does the same (`shotBlocked` in `src/engine/units/rules.ts`, `stopsShot` in `battle/terrain.ts`); it looks again
  every frame while the shooter walks, so it stops and fires as soon as the line is clear.

### Side-1 sprite rows past BATTLE.ART (`FUN_00454a00`, `FUN_00454f20`)
Only unit type 4's side-1 rows (y 9408 walking, 9920 fighting and dying) lie past the sheet's 9367 px. There is no
second surface: `FUN_00454f20` blits every unit from `DAT_005ea758`, the BATTLE.ART surface that `FUN_0041e250` sizes
from the PCX header (640×9367). Those rows are never drawn, because nothing makes a unit of type 4: training has no
row for it (`FUN_00433192`), garrisons use types 0, 1, 3, 5, 6, 7 (`FUN_00417180`), the new game 0, 1, 3, 5
(`FUN_00415320`), events 3, 6 and 7 and the spy 8 (`FUN_0043ebfb`, `FUN_0043e0b7`, `FUN_0044a050`), and the Sultan's
attacks have no case for it (`FUN_0043e261`). The table values are simply unused data, not a wrong reading of the
table layout.

### Track 7 (`FUN_00423c60`)
Track 7 is the credits music. `FUN_00423c60` plays "from 7 to 8"; its only caller is the main menu's Credits item
(`FUN_0041e610` case 5), when music is on (`DAT_0046b7b8`). `FUN_0041b14a` only scrolls the credits text. Leaving
the credits (`FUN_0041fd50`) plays track 2 again. Unlike the others, track 7 is not replayed when it ends: the window
procedure's MM_MCINOTIFY handler (0x41d317) replays the current track for 2..6 and 8, and does nothing for 7. The
remake plays it once too (`musicFor` in `src/game/audio/sounds.ts`). Each opening of the council plays the next track
of 5, 6, 8 and repeats that one (`FUN_00423b10`, called only from the council's set-up `FUN_0043c9b0`; its counter
`DAT_006f0898` starts at 0 and is not saved); the remake counts every time the council screen is shown after another
screen as an opening (`councilVisits`). The CD audio is not on either data CD.

### Missing army entry cells (`FUN_00424e61`, `FUN_004415b1`)
- **Braila←Giurgiu cannot happen.** Armies only move, attack and retreat along the council arrows (0x7516b8, see
  County adjacency above), and there is none between Braila and Giurgiu. The table does have an entry into Giurgiu
  from Braila (x 242, y 10, the north-east corner), which is just as unused. The remake takes its neighbours from the
  arrows too, so the pair is not one.
- **Giurgiu←Ostrov comes in at the top-left corner.** Ostrov→Giurgiu has an arrow, but its slot in the table
  (0x74fd00 / 0x74ff40) is never written, so it stays 0. An attack on Giurgiu from Ostrov, by either side, starts
  from cell (0, 0): `FUN_004415b1` / `FUN_00441969` take the entry cell (for the Sultan's attackers too, called with
  their last argument 1 from `FUN_00444855`), and `FUN_0044118d` / `FUN_004412a5` search outwards for the first free
  cell inside the map, near (1, 1). Ostrov lies east of Giurgiu, so that is the far side of the map. The stray Braila entry above (north-east, 10 cells from the top) is
  where an Ostrov entry would be expected, so it may have been typed under the wrong county (inferred). The remake
  does the same: a slot the table never writes reads as cell (0, 0) (`entryCell` in `deploy.ts`), and the army is
  placed on the nearest free cells.
