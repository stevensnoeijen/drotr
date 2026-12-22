# Battle engine internals from `DRACULA.EXE` (reverse-engineered)

Notes on how the original game runs a battle: units, selection, orders,
pathfinding, target acquisition and damage. They were found while patching the
original executable to run on modern Windows (no-CD, cnc-ddraw, CD audio as
OGG, English translation, gameplay hooks). They describe behaviour and data
layout only; no original code is reproduced.

Contributed by [@alexbud1984](https://github.com/alexbud1984) (PR #374). Two points were
later corrected against the English build; they are marked **Correction** below.
See [`REVERSE_ENGINEERING.md`](./REVERSE_ENGINEERING.md) for how findings like these
are made and checked.

Use them as a reference for matching the original's rules, for example the real
target-acquisition range instead of a hand-picked `aggroRange`.

## Which build

All addresses are virtual addresses (VA) in the **Dutch DeAgostini OEM build**
of `DRACULA.EXE` (PE32, **614,912 bytes**, image base `0x400000`).

| section  | VA         | file offset |
| -------- | ---------- | ----------- |
| `.text`  | `0x401000` | `0x400`     |
| `.rdata` | `0x469000` | `0x67e00`   |
| `.data`  | `0x46a000` | `0x68e00`   |
| `.idata` | `0x7a4000` | `0x95000`   |

The section VAs match the English build described in
[`MAP_FORMAT.md`](./MAP_FORMAT.md), but file offsets and the position of data
that follows the string tables differ. For example, `0x470900` holds text in
the Dutch build but the building-site count table in the English build,
because the Dutch strings are longer. Code addresses are probably the same, but
this has **not** been checked against an English executable. As
`MAP_FORMAT.md` already advises, anchor on code patterns rather than raw
constants.

## Global battle state

| VA               | type            | meaning                                                                  |
| ---------------- | --------------- | ------------------------------------------------------------------------ |
| `0x5e941c`       | `i32`           | index of the side array in use (the human player's battle)               |
| `0x5e9428[side]` | `Unit*`         | unit array for that side, `0x190` bytes per unit                         |
| `0x5e9390[side]` | `i32`           | number of **player** units. They occupy indices `0 .. n-1`               |
| `0x5e9360[side]` | `i32`           | total units. Enemies occupy indices `n .. total-1` of the **same** array |
| `0x7a1c68`       | `i32`           | number of currently selected units                                       |
| `0x5a8388`       | `u32[256][256]` | battle cell grid, indexed `x * 256 + y` (see below)                      |
| `0x7a2140`       | `i32`           | "immortal" flag (set by the `IAMIMMORTAL` cheat)                         |
| `0x5ea90c`       | `i32`           | pathfinding steps already spent this game tick                           |
| `0x5ea908`       | `i32`           | battle mode: `2` running, `3` paused                                     |
| `0x4931c0`       | `i32[]`         | sight table, indexed per unit kind, values `2..5`                        |

Player and enemy units share one array. Unit `+0x10` (owner) tells them apart.

## Battle cell grid (`0x5a8388`)

The battle is played on a **256×256** grid of half-tiles: the 128×128 county
map with each tile split 2×2. This is the half-tile grid the remake already
moves units on. Each cell is a `u32`:

| bits         | meaning                                                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0x0000ffff` | occupant: unit index **+ 1** (`0` = empty)                                                                                                                 |
| `0x00040000` | impassable terrain or wall                                                                                                                                 |
| `0x00100000` | tower/rampart cell. Units here get +4 detection range; crossbowmen here also shoot 4 cells further at a target that is not on one (English `FUN_0045a520`) |

A unit-at-cell lookup (`0x455430`, cdecl `(x, y) -> index or -1`) reads the low
16 bits and subtracts 1.

## Unit record (`0x190` bytes)

Offsets that were confirmed by reading code or watching live values:

| offset   | type  | meaning                                                                                                                                                                                                                                      |
| -------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `+0x10`  | `i32` | owner: `0` player, `1` enemy                                                                                                                                                                                                                 |
| `+0x128` | `i32` | program counter into the current order (see Orders)                                                                                                                                                                                          |
| `+0x130` | `i32` | attack target: unit index, `-1` = none                                                                                                                                                                                                       |
| `+0x134` | `i32` | own unit index **+ 1** (projectiles copy it to credit the shooter)                                                                                                                                                                           |
| `+0x14c` | `u8*` | current order (heap byte string). `NULL` = idle                                                                                                                                                                                              |
| `+0x16c` | `i32` | selected flag                                                                                                                                                                                                                                |
| `+0x178` | `f64` | health. The unit is marked dead (state `5`) when it drops below a constant (likely hit points)                                                                                                                                               |
| `+0x180` | `i32` | cell x (0–255)                                                                                                                                                                                                                               |
| `+0x184` | `i32` | cell y (0–255)                                                                                                                                                                                                                               |
| `+0x188` | `i32` | unit type (below)                                                                                                                                                                                                                            |
| `+0x18c` | `i32` | state: `0` idle, `1` moving, `2` fighting its target, `5` dead, `6` closing in on its target, `9` walking a manoeuvre route (English build, see [The Manoeuvre order](#the-manoeuvre-order)). See [Chasing](#chasing-order-9) for the others |

Unit types (`+0x188`) follow the order of the training screen and the select
hotkeys:

| value | unit                                     |
| ----- | ---------------------------------------- |
| 0     | swordsmen                                |
| 1     | crossbowmen                              |
| 2     | knight (2×2 footprint)                   |
| 3–4   | other infantry/spy slots (not confirmed) |
| 5     | battering ram                            |
| 6     | catapult                                 |
| 7     | cannon                                   |

A per-type table at `0x7a2050` (`0x20` / `0x40`) marks small and large
footprints.

## Orders are tiny byte programs

An order is a heap-allocated byte string at `+0x14c`, executed from `+0x128`:

| byte                | meaning                                                                                                        |
| ------------------- | -------------------------------------------------------------------------------------------------------------- |
| `0`–`7`             | one step in one of the 8 directions. A move order is the planned path as a direction string                    |
| `9`                 | attack the unit in `+0x130`                                                                                    |
| `0x0b`              | attack the wall or gate cell given in `+0x141`/`+0x142` (rams, artillery)                                      |
| `8`, `0x0a`, `0x0c` | Stop, Guard and Flee: one-byte orders written by the English `FUN_0045c200`, `FUN_0045c260` and `FUN_0045c3b0` |

A Manoeuvre has no byte of its own: it chains move orders through a list of
points kept in the unit ([The Manoeuvre order](#the-manoeuvre-order)).

Clearing an order (`0x45ccf0`, thiscall) frees the string and zeroes `+0x14c`
and `+0x128`. An idle unit is therefore `+0x14c == NULL` and state `0`. Live
logging confirmed this both before and after a move completes.

## Orders issued by the player

| VA         | convention                               | what it does                                                                                                          |
| ---------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `0x459930` | thiscall `(x, y, a3, force)`, `ret 0x10` | **move to** cell. With `force == 0` it only acts on selected, non-busy units                                          |
| `0x45a1c0` | thiscall `(x, y, force)`, `ret 0xc`      | **attack whatever is at** cell `(x, y)`. A unit becomes order `9`, a wall becomes `0x0b`, empty ground becomes a move |
| `0x4582a0` | thiscall `(x0, y0, x1, y1)`              | select if inside the rectangle (plain click or rubber band)                                                           |
| `0x4583d0` | thiscall `(x0, y0, x1, y1)`              | add to the selection if inside (SHIFT)                                                                                |

Mouse handling for battles sits around `0x44c5a0`–`0x44d600`. The game polls
the button once per frame, so the second press of a fast double-click is often
missed. Watch window messages if you need double-click.

The `CTRL+S/C/K/J/T/N` "select visible …" hotkeys (checks from `0x44e237`) use the
on-screen rectangle as `camX*2-2 < x < camX*2+26` and `camY*2-2 < y < camY*2+26`
(camera at battle object `+0x57a58` / `+0x57a5c`), i.e. about 28×28 cells.

## The Manoeuvre order

Addresses of the English build, read in the Ghidra dump and the disassembly
(observed unless marked). In this part of `.text` the Dutch build's functions
sit `0x540` higher: the English move-to `FUN_004593f0`, attack `FUN_00459c80`
and clear-order `FUN_0045c7b0` are the Dutch `0x459930`, `0x45a1c0` and
`0x45ccf0` above.

A manoeuvre is **not an order byte program of its own**. Each unit keeps a
list of route points, and a unit state (`9`) chains plain move orders
(direction strings, see [Orders](#orders-are-tiny-byte-programs)) through
them, one leg at a time. The game's help text (`0x46daec`) gives the keys:
"Manouvre - Add Point - M", "Delete Point - BACKSPACE", "Execute - RETURN".

**Unit fields.**

| offset   | type      | meaning                                                                                             |
| -------- | --------- | --------------------------------------------------------------------------------------------------- |
| `+0x5c`  | `i32[20]` | route point x (cell)                                                                                |
| `+0xac`  | `i32[20]` | route point y (cell)                                                                                |
| `+0x100` | `i32`     | while points are added: how many there are. While the route runs: the index of the leg being walked |
| `+0xfc`  | `i32`     | length of the running route                                                                         |
| `+0x18c` | `i32`     | state `9`: walking a route                                                                          |

The unit set-up functions (`FUN_00456630` and its four siblings up to
`0x456dc0`) zero `+0xfc` and `+0x100`. The battle save (`FUN_0045c7e0`) and
load (`FUN_0045d140`) write and read both arrays (`0x50` bytes each) and both
counters, so a route survives a save.

**Input** (battle input handler `FUN_0044ba30`).

- The Manoeuvre button is panel button 7 (`0x787dec`, made in `FUN_00415550`
  with hotkey `0x4d`, `M`). Clicking it or pressing `M` without Ctrl
  (`FUN_0045dbe0`) sets the click mode (battle object `+0x57a68`) to 7, like
  Walk (0), Attack (1) and Patrol (4); the other buttons act at once. While
  mode 7 is set the panel shows "Maneouvre" (`FUN_0044fb00`, string
  `0x4922a4`); the hover help is "Manouvre" (`FUN_00450110`).
- In mode 7, a left click on the battle map, or on the minimap (cell =
  screen position × 2 − 30), with at least one unit selected, calls
  `FUN_0045c2a0(x, y, 0)` for every player unit. After the click the mode goes
  back to the default (`0xb`), as after any click in a mode, so **each point
  takes its own `M` (or button) and click**.
- `FUN_0045c2a0` acts on selected units only (or with its third argument set,
  which no caller does). It stores the cell at index `+0x100` of the two
  arrays. Below 18 points it then adds one to `+0x100`. When the point it
  stored was the 19th (`+0x100` was `0x12`), it starts the route at once:
  `+0xfc = 18`, `+0x100 = 0`, state `9`, and a move to point 0.
- **Enter** (`VK_RETURN`) calls `FUN_0045c330(0)` on every player unit: a
  selected unit with at least one point starts its route (`+0xfc` = number of
  points, `+0x100 = 0`, state `9`, move to point 0). With no points it does
  nothing.
- **Backspace** (`VK_BACK`) without Ctrl calls `FUN_0045c380` on every player
  unit: a selected unit forgets its last point (`+0x100` minus one, not below
  0). Ctrl+Backspace is the invert-selection key instead.
- Enter and Backspace are read in the keyboard chain at the end of the
  handler, in any click mode. Like the other keys there they act once per
  press: the key is remembered in `0x7a0f28` until released (inferred).
- The enemy AI never builds a route: these three functions have no other
  callers.

**How many points.** A route takes **1 to 18 points**. The arrays have room
for 20, but only 19 are ever written, and the 19th click starts the route
with a length of 18, so that 19th point is stored but never walked to.

**Walking the route.**

- Each leg is an ordinary move to the point: `FUN_004593f0(x, y, 0, 0)` for
  the first, `(x, y, 1, 0)` for the next ones. Every unit finds its own path
  to the same cell; the Formation walk toggle (`0x492190`, see
  [Formation walk](#formation-walk)) plays no part.
- The per-unit tick (`FUN_004571c0`) runs state `9` exactly like state `1`
  (walking), at the same pace. When a walker finds a friend in the cell it
  steps into, the step code (`FUN_004580e0`) groups state `9` with the
  walking states `1`, `3` and `6`.
- When a leg's path runs out and the unit stands on its destination
  (`FUN_004580e0`, the state switch at `0x4591bd`): in state `9`, if
  `+0x100 < +0xfc - 1` it adds one to `+0x100` and moves to that point;
  otherwise it clears `+0xfc`, `+0x100` and the state to 0. If it stops short
  of the point it paths there again, as any walk does.
- The waits for a blocked step (state `0xb`, previous state kept in `+0x164`)
  and for the per-tick path budget (state `8`, kept in `+0x168`) give state
  `9` back afterwards, so a route survives them.
- The route ends early (state 0, inferred from the order runner in
  `FUN_004580e0`, which sets state 0 on any order byte above 7) when the unit
  gets Stop (`8`) or Guard (`0x0a`), and when the 16-frame
  target scan (`FUN_00456df0`) gives it an attack (`9`). The scan does not
  skip state `9` as it skips `1`, so an unselected unit on a route turns on an
  enemy that comes in range, where a plain walker would not. `+0xfc` and
  `+0x100` are not cleared then. Flee (`0x0c`, `FUN_0045c3b0`) sets state 0
  itself.
- A plain move order (`FUN_00459b80`) leaves state `9` alone (it only turns
  `2`, `3` and `0xc` into `1`), so a unit sent somewhere in the middle of a
  route walks on to its next point once it gets there (inferred).
- While a route runs, `+0x100` is the leg index, so adding (`M`) or deleting
  (Backspace) points, or Enter, for a selected unit on a route changes that
  route's points and where it goes next (inferred).

## Formation walk

English build, read in the Ghidra output and the disassembly (observed
unless marked).

**The flag.** The byte `0x492190` is **1 at start, meaning formation walk is
off**. It is a static that is never reset: its only two writers in the EXE
are the toggles below (`0x44d41d`, `0x44d52d`), not the battle set-up or the
loading of a save, so it keeps its value from one battle to the next for as
long as the game runs. The remake keeps it the same way
(`selection-controls.ts`). The battle input handler `FUN_0044ba30` flips it on:

- Space without Ctrl (`0x44d519`), once per press (latched in `0x7a0f28`
  until released, like Backspace). Ctrl+Space deselects every unit instead.
- A left press (`0x44d40e`, edge of the button latch `0x49224c`) in the
  panel box (0x1b, 0x15e)-(0x84, 0x170) (`FUN_00421b50`), which holds the gem
  and its label.

Both set `0x492194` (redraw the panel) and play sound `0x14`
(`FUN_00424b90`).

**On the panel** (`FUN_0044fb00`): a gem at (0x1b, 0x15e) from BATTLE.ART,
red (0xaf, 0x1018)-(0xc1, 0x102a) while on (flag 0) and grey
(0xc1, 0x1018)-(0xd4, 0x102a) while off, and "Formation walk" (`0x492294`)
at (0x32, 0x15e) in the 15-pixel font (`0x5ea728`). The help line
(`FUN_00450110`) has no tip for it; the help text (`0x46dba0`) lists
"Formation Walk - SPACE".

**A ground order.** The walk click (`0x44c630`) and the order at a cell
(`FUN_00459c80`, for empty ground) read the flag:

- **Off**: `FUN_0044b830` plays the acknowledgement once, and every selected
  unit is sent to the clicked cell on a path of its own (`FUN_00459b80`).
  Where it finds the cell taken on arrival, the step code (`FUN_004580e0`)
  moves its destination by up to one cell at random and paths again.
- **On**: `FUN_0044b430(x, y)` runs once per click (guard `0x7a1440`):
  1. The **leader** is the selected unit with the smallest Manhattan
     distance from its cell (`+0x180`, `+0x184`) to the clicked cell; on a
     tie the first one in the unit list. Every selected unit gets the
     leader's index in `+0x150`.
  2. The leader paths to the cell (`FUN_004593f0(x, y, 1, 0)`). If that
     finds no path, nobody else gets the order.
  3. Every other selected unit gets a copy of the leader's direction string
     (`+0x14c`, length `+0x12c`), its old destination in `+0x34`/`+0x38`, a
     new destination (`+0x2c`, `+0x30`) of its own cell plus the leader's
     destination minus the leader's cell, and state 1 (walking). So the
     group walks the leader's path side by side and arrives in the shape it
     set out in.
  4. The acknowledgement: the unit's voice for one selected unit
     (`FUN_00459970`), else a group voice (`FUN_0044b730`).
- **While walking** (`FUN_004580e0`, for every walker, not only followers),
  a step into a cell that is not free (`0x4ffff`: terrain or a unit) goes one
  of these ways:
  - A friend in a walking state (1, 3, 6 or 9) stands in it: the unit goes to
    state 8. The next frame `FUN_004571c0` (case 8, `0x4578ce`) gives it back
    the state it had and tries the same step again, so it waits for the
    friend without a new path, for as long as that friend keeps walking.
  - Anything else: it counts the cells around it (8, or 12 for a 2x2 unit)
    that hold no unit. If none of them is open ground too, it goes to state
    `0xb`, which tries the step again after 11 frames and paths anew after 100.
  - Otherwise, if its destination is free, it paths there around the units
    (`FUN_004593f0(dest, 0, 1)`), at once. If the destination is taken or not
    open ground, it moves first:
    - inside a building (`0x100000`), one-cell units only: to x + 1 if no unit
      is there, else to x - 1 if none is there, else it stays the same;
    - with fewer than 4 of the 8 cells around the unit free of units (6 of the
      12 for a 2x2 unit): not at all, the unit waits in state 8;
    - else by `rand(3) - 1` on each axis, kept to 1..0xfe; for a 2x2 unit by
      `rand(5) - 2`, kept to 1..0xfd (`FUN_00421a40(n)` is `rand % n`).

    A failed search leaves the unit its old destination, path and state, so it
    tries again the next frame.

  **The way out of a jam:** state 8 is not one of the walking states, so a
  friend that is held up itself is not waited for. Of two friends that want
  each other's cell the first goes to state 8, the second finds it there and
  paths around it, which puts the second back in state 1, so the first goes
  on waiting. A wait therefore always ends in a unit that moves or finds a
  new path. It also means that only the second unit of a file waits: the
  third finds the second in state 8 and goes round. A group in formation can
  spread out on the way, but every unit keeps its own destination.

  **Correction:** this note first said a group keeps its shape on the way
  because units wait for friends without limit.

- When a unit's string runs out away from its destination it paths there, as
  any walk does.
- **Paths** (`FUN_004593f0(x, y, a, force)`): a destination on terrain
  (`0x40000`, for a 2x2 unit under any of its four cells) comes back towards
  the unit, one cell at a time on both axes until each is level with it, to
  the first cell clear of terrain. If that is the unit's own cell it stops
  and the function returns 0. With `a` = 1 (a new order) only terrain blocks
  the search, with 0 units do too (`0x4ffff`). A search looks at no more than
  10,000 cells.
- `+0x150` (the leader's index) is only written, saved and loaded in the
  battle code (`0x44a000`-`0x45f000`), never read: followers do not look at
  their leader again after the order.

**A patrol** (click mode 4, `0x44cd89` and `0x44cda4`) is always given in
formation, whatever the flag: it calls `FUN_0044b180`, which chooses the
leader and copies its path as `FUN_0044b430` does and then stores each unit's
own cell in `+0x54`/`+0x58` and sets state 3. Two slips in it: it does not
look at whether the leader found a path, and it stores the cell and sets state
3 (unless dying) for every unit in the list, selected or not. A unit that was
not selected would then patrol between its cell and its old destination
(inferred).

**In the remake**: the orders are in `src/game/battle/orders.ts`
(`orderUnits`, `followLeader`), the rule for a taken destination is
`takenGoal` in `unit-rules.ts`, and the movement system
(`src/engine/units/systems.ts`) does the waiting and the new paths. The gem,
its label, the click box, Space and sound `0x14` are in `battle-panel.ts` and
`battle.ts`. They follow the rules above, with these exceptions, listed in
[`DIFFERENCES.md`](./DIFFERENCES.md): when a unit that found no way looks
again, when it gives up, which held-up units look for enemies, and the two
slips of the patrol order. The destination also moves until it is free within
one frame instead of once per search.

## Selecting

In the battle input handler `FUN_0044ba30` (English build, observed).
`FUN_00421980(vk)` tells whether a key is down (`0x10` Shift, `0x11` Ctrl). A
unit's selected flag is `+0x16c`, the selected count `0x7a0f98`.

**Click and drag.** A left press on the map or minimap released within 3 px is
a click, one that moved further a drag box. Both pick a per-unit function by
the keys held at the release, testing Shift first (`0x44d22a` for a box,
`0x44c464` for a click in mode `0xb` on a cell holding one of our units):

| Held at release              | Function       | Units in the box | Units outside it |
| ---------------------------- | -------------- | ---------------- | ---------------- |
| neither                      | `FUN_00457d60` | selected         | deselected       |
| Shift (with or without Ctrl) | `FUN_00457e90` | selected         | kept             |
| Ctrl                         | `FUN_00457fa0` | flipped          | kept             |

All three skip dying units (state `+0x18c` = 5) and enemy units (`+0x10` = 1).
A big unit (size `0x40`) is in the box when any of its 2x2 cells is.

**Keys.** With Ctrl held, with or without Shift, polled every frame:

- `A` (`0x44e086`): selects all our units that are not dying.
- `V` (`0x44e104`): also selects those strictly between camera − 2 and
  camera + 26 on each axis. Nothing is deselected.
- Space (`0x44e1ce`): deselects every unit.
- `S`, `C`, `K`, `J`, `T`, `N` (from `0x44e237`, in that order, unit types
  0, 1, 3, 5, 6, 7): selects our units of that type that are not dying, inside
  the view rectangle of `V`, or with Shift anywhere on the map. Nothing is
  deselected, so the kind is added to the selection.
- Backspace (`0x44dbce`): flips the selected flag of our units strictly inside
  the view rectangle (`0x44dc7c`), or with Shift of all of them (`0x44dbfe`).
  It runs once per press (latched in `0x7a0f28` until the key is released).

**Number keys** (from `0x44dedd`, polled every frame). The group table at
`0x788328` holds 10 groups of one flag per unit, zeroed at battle set-up
(`0x44a182`) and on returning to the battle after Esc (`0x44a6d9`).

- Ctrl held (`0x44dedd`), with or without Shift: the group becomes a copy of
  every unit's selected flag.
- Shift only (`0x44df43`): the units flagged in the group are selected too.
  Nothing is deselected and the group does not change. The help text says
  Shift + digit adds the soldiers to the group; the code does the opposite.
- Neither (`0x44dfdb`): the selection becomes a copy of the group, so a group
  never assigned deselects everything.

The Ctrl+Backspace and Shift + digit loops do not test for state 5, so they
can select a dying unit for the length of its death. It takes no orders, and
the remake selects living units only.

## Pathfinding (`0x422c30`)

In the English build: `FUN_00422b30` and `FUN_00422fa0` (the two
routines), step counter `0x5e9cac`, cleared every frame in `FUN_0044f530`.

The original already uses a proper A\* variant:

- **Two-ended:** two open lists, one growing from the start and one from the
  goal, expanded alternately. The search ends where they meet.
- **8 directions.** Cost **16** orthogonal, **23** diagonal (≈16·√2).
- **Heuristic:** Manhattan distance × 16. It slightly overestimates
  when diagonal moves are possible, so paths are near-optimal rather than
  optimal.
- **Blocking:** an argument chooses whether only terrain blocks (`0x40000`) or
  units do too (`0xffff`).
- **Open list:** per-cell `next`/`prev` arrays (`0x6403b8`, `0x6803b8`) with a
  sorted linked-list insert, O(n) per insertion.
- **Limits:**
  - **10,000 expanded nodes** per search (`cmp …, 10000` at `0x422dab`, and
    `0x42321e` in the second routine).
  - **10,000 steps per game tick** shared by all units (`0x5ea90c`, checked at
    `0x459a43` and `0x459b13`).

  When the per-tick budget is exhausted, the unit waits and retries the search
  on the next frame. **This is why large armies in the original are slow to get
  moving and bunch up on trees and walls.**

  The remake keeps the shared budget in `src/game/battle/path-budget.ts`:
  `PATH_STEPS_PER_FRAME = 10_000`, refilled in proportion to game time
  (`FRAME_SECONDS = 0.05` per original frame). The battle's visual tick,
  `BATTLE_TICK_SECONDS = 0.05`, is the same 50 ms frame (see
  [`PROJECTILES.md`](./PROJECTILES.md)).

  **Correction:** this note first said the unit walks straight at the target
  when the budget runs out. The English build shows it waits and retries
  instead.

  Raising both limits 20× (to 200,000) removed the stuck-unit problem without
  measurable stutter on a modern PC.

The move-order code (`0x459930`) first walks the goal back toward the unit
until it finds a cell without `0x40000`, then plans a path.

## Target acquisition (around `0x4574c7`)

Every unit runs a nearest-enemy scan **once every 16 frames**, staggered by
unit index: `(index + frame) % 16 == 0`.

- It is skipped for units in state `1` (moving), `2` (engaged) or `5` (dead).
- Distance is **Chebyshev** in cells: `max(|dx|, |dy|)`.
- The nearest enemy is attacked (order `9`) if it is within:

| owner                                 | range in cells  |
| ------------------------------------- | --------------- |
| player                                | `2 * sight + 2` |
| enemy AI                              | `2 * sight + 4` |
| either, standing on a `0x100000` cell | `+ 4`           |

`sight` comes from the table at `0x4931c0` (values 2–5), so the player's
detection range is **6–12 cells** and the AI's 8–14. The enemy deliberately
sees further.

`SHATTERTHEFOG` sets the sight entries to `7`.

Checked in the English build (`FUN_00456df0`, sight table `0x492560`,
indexed `type * 2 + upgrade level`, frame counter `0x7a0ad4`): the rules
above hold, and the +4 on a `0x100000` cell is detection range for every
unit, not firing reach. It also shows:

- Juggernauts (type 5) never scan. In the remake they also cannot be ordered
  at, or turn on, anything but siege equipment (types 5–7) and structures
  (design choice; see [Walls, towers and gates](#walls-towers-and-gates)).
- A **selected** player unit (`+0x16c`, unless in state 4) skips the scan.
  Instead the unit tick (`FUN_004571c0`) checks, every frame while the unit is
  idle in state `3` or `6` (state `0` runs the order script instead), the 3x3
  cells around it. The first enemy it finds (side other than its own and
  than `2`) becomes its target (`+0x130`) and the tick calls the **melee**
  routine `FUN_00459ee0` for every unit type, with no type test: a selected
  catapult, cannon or crossbowman next to an enemy hits it in melee (attack
  table `0x4923b0`, plus `rand(6) + 1`, plus 2 for stance `2`), not with a
  shot. If the target is not actually next to it, the unit steps towards it.
  Only state `2` (an ordered attack) picks shot or melee by type. The remake
  does the same (`adjacentOnly` in `unit-rules.ts`; a unit on guard keeps
  scanning; a target the player ordered is fought with the unit's own
  weapon). A selected juggernaut stays limited to siege equipment by
  `canAttack` (design choice, see Walls, towers and gates), though the EXE
  has no such test here.
- The frame counter runs 0..16 (`FUN_0044f530` resets it above 16), so a
  unit whose index is a multiple of 16 looks twice in each 17 frames.

Firing reach is separate (`FUN_0045a520`): `2 * 0x492518[type * 2 + level]`
cells (Chebyshev), plus 4 for a crossbowman standing on a `0x100000` cell
whose target is not on one. The table at `0x4925a8` is the reload: a unit
fires only once the frames since its last shot (`+0x138`) exceed `8 *` that
value. The remake does the same (`unitStats` in `unit-rules.ts`): a unit is
a shooter when its `0x4925a8` entry is above 0, and melee units keep a
reload of their own (design choice).

## Chasing (order 9)

Addresses of the English build: the unit's tick `FUN_004571c0`, the target
scan `FUN_00456df0`, the melee and shooting routines `FUN_00459ee0` and
`FUN_0045a520`, the move order `FUN_004593f0` and the walk step
`FUN_004580e0`. Everything here is **observed** in the code unless marked
otherwise; none of it was watched at runtime.

**The original never gives up a chase because of distance.** Nothing in
these routines compares the distance to the target with a limit, and the
stance (`+0x14`) plays no part: cowards, normal units and berserkers chase
the same way. A unit keeps its target until one of these happens:

- **The target dies.** In state `2` the tick sees the target in state `5`
  and gives the unit order `8` (stop): state `0`, the order cleared, and its
  destination (`+0x2c`/`+0x30`) set to where it stands, so it does not walk
  back. A guard (below) gets order `10` instead and stays on guard.
- **The 16-frame scan picks another enemy.** The scan (see
  [Target acquisition](#target-acquisition-around-0x4574c7)) is skipped in
  states `1`, `2` and `5` but not in state `6`, so it also runs while a unit
  closes in on its target. If the nearest enemy is within the unit's
  detection range, the scan gives it a new order `9` at that enemy, which
  may be the same target: the unit then plans its path again from the
  target's new cell. If no enemy is within range, nothing changes and the
  unit keeps after its target. A **selected** unit skips the scan, so it
  keeps its target whatever comes near (it does attack an enemy in a cell
  next to it).
- **An enemy steps next to it.** While it closes in (state `6`), an
  unselected unit attacks any enemy in a cell next to it, checked every
  frame (`FUN_004571c0`, states `3` and `6`).
- **No path is found.** The path search fails when no way leads to the
  target or after 10,000 expanded cells (`FUN_00422b30` returns `-1`). The
  move order then keeps the unit's previous destination; the unit walks back
  there, or stays idle if it stands on it. _Inferred_ from the code; this is
  not a distance rule, and the next scan may pick the same target again.
- **The player or the unit's own state ends it**: a new order, Stop, Flee,
  or breaking when hit (`FUN_0045c3b0`).

How a unit closes in:

- Order `9` sets state `2` and clears the order; the target stays in
  `+0x130`. In state `2` the tick calls `FUN_00459ee0` for melee units
  (types 0, 3, 4) and `FUN_0045a520` for shooters (types 1, 6, 7).
- **Melee:** when the target is not in a cell next to it, the unit goes to
  state `6` and is sent along a path to the cell the target stands on at
  that moment (for a 2×2 unit or target, a cell beside it). It walks the
  whole path unless the scan above interrupts it (the target may have
  moved on); at its end `FUN_004580e0` sets state `2` again, which strikes
  or plans a new path to where the target is now.
- **Shooters:** when the target is beyond firing reach, the unit goes to
  state `6` and takes **one** step towards it, then state `2` checks the
  reach again. When a cell between them blocks the shot, it walks to the
  target's cell instead.
- A player's attack order (`FUN_00459c80`) writes the same order `9` and
  target as the scan. The original keeps no mark of who chose the target;
  only selection protects it from the scan.

**Guards** (`+5`, set by the guard button through `FUN_0045c260`, which
also gives order `10`, state `4`) never chase. When their target is out of
reach, `FUN_00459ee0` and `FUN_0045a520` put them back in state `4` where
they stand.

The unit states met on the way (`+0x18c`):

| state | meaning                                                                                                             | set by                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `0`   | idle                                                                                                                | order `8` (stop), the end of a path         |
| `1`   | moving under orders                                                                                                 | `FUN_004593f0`                              |
| `2`   | fighting its target                                                                                                 | order byte `9`; the end of a state-`6` path |
| `3`   | walking back and forth between two cells (_inferred_: at the end of each path it plans one back to `+0x54`/`+0x58`) | no writer found                             |
| `4`   | guarding                                                                                                            | order byte `10`                             |
| `5`   | dead                                                                                                                | health below 0                              |
| `6`   | closing in on its target                                                                                            | `FUN_00459ee0`, `FUN_0045a520`              |
| `7`   | attacking a wall or gate                                                                                            | order byte `0x0b`                           |
| `8`   | waiting a frame, then back to the state in `+0x168`                                                                 | path budget spent, or blocked               |
| `9`   | walking a route of several points (`+0xfc` points)                                                                  | `FUN_0045c2a0`, `FUN_0045c330`              |
| `0xb` | boxed in by other units; waits up to 10 frames, then back to `+0x164`                                               | `FUN_004580e0`                              |
| `0xc` | walking to a wall or gate that is out of reach                                                                      | `FUN_0045ae40`                              |

**Correction:** the unit record first read state `6` as "stepping away".
Only `FUN_00459ee0` and `FUN_0045a520` set it, when a unit moves towards its
target.

The remake differs: it drops a target the unit picked itself once it is
more than 1.6 times the detection range away (berserkers never do), keeps a
target the player gave whether selected or not, and does not look for a
nearer enemy while it chases. See [`DIFFERENCES.md`](./DIFFERENCES.md).

## Damage (`0x45ba10`)

thiscall `(this = victim, damage, attacker_index)`, `ret 8`. `attacker_index`
is `-1` for scripted damage.

Callers:

- **Melee hit** (`0x4564b7`): victim = `units[attacker+0x130]`, attacker =
  `attacker+0x134 - 1`.
- **Projectile hit** (`0x45665c`): attacker = `projectile+0x134 - 1`.
- **Another strike path** (`0x45a687`).

The function checks `0x7a2140` (immortal) for player units before applying
damage.

**Original behaviour worth matching or deliberately fixing:**

- A unit hit by an enemy **crossbow bolt** retaliates (normal and berserk units
  turn on the shooter, cowards flee). Other hits assign no target: an idle unit
  only reacts if the next 16-frame scan picks the attacker, and a moving unit
  ignores attackers until it arrives.

  In detail (English `FUN_0045b4d0`; Dutch `0x45ba10` with its tail at
  `0x45c489`): the hit unit reacts only when it is not selected and is idle
  (state 0, 3, 4 or 6, not walking). A coward, or an idle juggernaut, runs to
  the point mirrored away from the shooter; the others attack the shooter's
  cell. Before the damage, when the attacker is a crossbowman, catapult or
  cannon, every unselected idle friendly unit in the 3×3 cells around the
  victim joins in the same way (cowards run, the others attack the
  shooter's cell). Enemy units react only when their county's owner flag
  (`0x6f0fe4`) is set, inferred to mean when they defend.

  **Correction:** this note first said hit units never retaliate. The English
  build (`FUN_0045b4d0`) does it on crossbow hits, and the Dutch `0x45ba10`
  makes the same calls in a split-off tail that was missed.

- Crossbowmen do not back away from melee.

Effects marked _inferred_ were read from the code, not watched in play.

### Damage roll

The attacker rolls, and the hit function takes the victim's defence
(`0x492440[type*2 + level]`, 2 less for a berserker) off the roll; nothing
happens to the HP when that leaves 0 or less:

| Hit                   | Roll                                  | Function       |
| --------------------- | ------------------------------------- | -------------- |
| Melee                 | attack + 1..6, 2 more for a berserker | `FUN_00459ee0` |
| Shot that hits a unit | attack + 1..10                        | `FUN_00455c10` |

So a swordsman (attack 3) hitting a swordsman (defence 5) does 0 to 4.

**Blow counter and veterans** (English build, observed in the disassembly).
Both roll functions keep the attacker's counter at `unit+8`: after the roll
(berserk 2 included) it goes up by one (`inc` at `0x455f33` and in
`FUN_00459ee0`), and when the new value is above 15 (`cmp 0xf` at `0x455f3d`)
the roll is multiplied by the double at `0x469240`, **1.25**
(`fild roll; fmul [0x469240]` at `0x455f46` and `0x45a105`), and truncated by
`__ftol` (`0x45f350`, which sets the rounding to chop). The defence comes off
afterwards, so the 16th blow is the first that gets the factor. What counts:

- Every melee blow of any unit type, including a catapult's or cannon's
  (`FUN_00459ee0`).
- Every crossbow bolt that was rolled to hit and lands on a unit
  (`FUN_00455c10`, the branch with the hit flag `unit+4` set by
  `FUN_0045a520`). A bolt that missed does not count.
- Not the shots of juggernauts, catapults and cannons (types 5, 6, 7): they
  take their own branch in `FUN_00455c10`, which rolls attack + 1..10 with no
  counter and no factor, at a unit or a wall.

The selection marker draws the white veteran light while the counter is above
15 (`FUN_00454f20`, see `EXE_FORMATS.md`). The same counter also decides a
firing unit's accuracy in `FUN_0045a520` (`0x45a960`): below 15 it is
multiplied by 1.25 as well (and by 1.25 for a target closer than half the
firing reach, `0x45a949`), then halved behind a wall. The remake does all three.

## Walking speed

The movement function (`FUN_004580e0`) moves a unit its speed
(`0x4924d0[type*2 + level]`) in pixels every frame: 2 for swordsmen,
crossbowmen and juggernauts, 4 for knights, 1 for catapults and cannons.
Below 25% health a unit walks 1 slower, at least 1; catapults and cannons do
not slow down. At the normal game speed of about 20 frames a second
(`FRAME_SECONDS`) a point of speed is 20 px/s; the remake's `walkSpeed` uses
that.

## Walls, towers and gates

Addresses of the English build. Every wall, tower and gate tile of a castle,
fortification or tower has its own hit points and breaks on its own.

- **Hit points** (`FUN_0040f8a0`): a tile starts at **255** if BUILDING.MAP
  variant 0 blocks any of its four cells (`0x40000`), if its first cell is a
  tower inside (`0x100000`), or if it is one of the two or three gate tiles
  at a gate site. Everything else in a building is 0: the courtyard and the
  houses in it. Bridges (kind 0) are never entered in the building map
  (`0x4c7758`), so nothing can hit them.
- **States** (`FUN_00410eb0`, `FUN_00412110`): each tile shows and blocks
  like the BUILDING.MAP variant its hit points stand for. Tiles that start at
  0 always show variant 0.

  | hit points            | state                                                            | variant |
  | --------------------- | ---------------------------------------------------------------- | ------- |
  | 181–255               | intact                                                           | 0       |
  | 1–180                 | damaged: a gate lets units through, a wall or tower still blocks | 1       |
  | 0 or less (set to −1) | destroyed: open ground                                           | 2       |

- **Damage** (impact in `FUN_00455c10`): `attack + rand(6) + 1` with
  `rand(6)` 0..5 and the attack table `0x4923b0`, on the tile the shot lands
  on. Only types 5–7 do it, and only for a shot fired at a wall (order
  `0x0b`): a shot at a unit that lands on a wall does nothing to it, and a
  shot at a wall does nothing to units.
- **Collapse**: a destroyed tile leaves its eight neighbours at 180 at most.
- **Gates** of strongholds and fortifications (kinds 2 and 3), after every
  hit (`FUN_00410eb0`, the gate site `+0x2740`/`+0x2744` from
  `FUN_0040f1b0`; a second gate at `+0x274c`/`+0x2750` for stronghold
  styles 2 and 5). The site row is the wall over the gate, the row under it
  the three doors:
  - a hit on the left or right end of the wall over the gate, when the end
    is then lower than the middle, strikes the middle for the difference:
    a hit of its own, which adds to the damage counter, shakes, and can
    destroy it;
  - a hit on a door gives all three doors its hit points (a plain
    assignment: it can even raise a door that a collapse had shaken lower);
  - once any of the six tiles is at 0 or less, all of them are set to −1,
    lose their mark in the building map (`0x4c7758`) and the gate's flag in
    `+0x2754` is set; a broken gate takes no more of this.

  Only a direct hit is shared: the 180 a collapse leaves on a door or an end
  is not passed on. Each column of the gate art follows its own door
  (`FUN_0040f9c0`), so a gate can show half broken. Fortification styles 3 to
  5 get no gate site from `FUN_0040f1b0`.

- **Gate art** (`FUN_0040f9c0`, `FUN_004101d0`): per state and with the doors
  shut or open, see [`MAP_FORMAT.md`](./MAP_FORMAT.md).
- **Firing** (`FUN_0045ae40`): accuracy is the chance to land on the tile
  aimed at; a miss lands up to one cell off on each axis. Walls in between
  do not lower it, as they do at units. A juggernaut attacks from the next
  cell.
- **When it stops** (`FUN_004571c0`): artillery goes on until the tile is
  destroyed, a juggernaut until the one it rams is no longer intact.
- **Misfire**: one cannon shot in 1000, at a wall (`FUN_0045ae40`) or a unit
  (`FUN_0045a520`), does 500 damage to the cannon itself instead.
- **Sounds**: `0x38` for a hit, at its place; `0x56` for a collapse and `0x49`
  for a juggernaut through a gate, at full volume.
- **On screen**: nothing shows a tile's hit points. The panel's help line
  (`FUN_00450110`, at (0x14, 0x1b0)) explains only the buttons under the
  mouse, the mode line (`FUN_0044fb00`) only the click mode, and the cursor
  (`FUN_00451fd0`) reads the hit points of a gate's tiles (`> 0xb4`) only to
  pick its shape. No other reader of the hit points (`FUN_0040f8a0` and its
  callers) draws text, and the EXE holds no `%` format for a percentage.

A damaged tower has no `0x100000` cells, and its inside is blocked: units on
it lose the tower's bonuses, and cannot leave until it is destroyed.

The remake (`src/game/battle/structures.ts`, `siege.ts`) differs in these:

- The EXE has no Attack order at a wall: the Attack mode only attacks units.
  The plain order on a wall cell (`FUN_0044ba30`, a left click there) gives
  selected juggernauts, catapults and cannons the wall order, for any wall,
  its own side's too, and the cursor shows the sword over it
  (`FUN_00451fd0`). The remake orders with the right mouse button: the plain
  order attacks enemy structures only, and our own siege equipment attacks
  our own castle only in the Attack mode or with Ctrl held, which also shows
  the sword there.
- The EXE lets a juggernaut be ordered only at the doors of a shut, intact
  gate (`FUN_00459c80`), and so does the remake. Ordered at a gate it cannot
  get to, it takes the first gate in its way.
- In the EXE the shock of a collapse is not shared between the tiles of a
  gate, which can leave it half broken. In the remake the doors always break
  as one: the shock is shared too (the doors take the lowest, the middle of
  the wall over them follows its ends), without adding to the damage
  counter, as in the EXE. Direct hits are shared as in the EXE.
- In the EXE all six tiles of a gate fall once any of them is destroyed. In
  the remake the doors and the wall over them fall apart from each other:
  broken doors leave the wall over them standing (shaken to 180 where it is
  next to the door that was hit), and a broken wall over the gate leaves the
  doors standing. So each shows its own health (see below).
- Fortifications of styles 3 to 5, which have no gate site in the EXE, get
  the gate the remake finds in BUILDING.MAP, with the same rules (its doors
  only: there is no wall over it to follow).
- A broken gate with open doors on a stone floor shows its own art at `0x62a`
  and `0x64a`, where the EXE's tile numbers give plain rock.
- `FUN_00410d30` is meant to do 666 damage to units on a tile artillery hits,
  but clamps its county coordinates to the size of the building and so misses
  them. It is left out.
- The siege AI is only partly ported, see [below](#the-siege-ai).
- With the mouse over a wall, tower or gate tile, the first status line of
  the panel shows its health, as "Wall 78%": the hit points over 255 in
  whole percent, rounded down, 0% once destroyed (`healthPercent`). A door
  of a gate reads "Gate", counting down from 255 to the 180 hit points
  where the gate breaks (`gateHealthPercent`), so it reaches 0% as the gate
  is broken and drawn open, a tile of a lone tower "Tower", any other "Wall":
  the wall over a gate and the towers of a castle too, since
  BUILDING.MAP marks a stronghold's wall walks with `0x100000` like a
  tower's inside. Nothing shows over unexplored land, and a button's help
  goes first.

### The juggernaut's ram

Addresses of the English build, all **observed** in the code. Unit fields:
`+0x20` animation (0 walk, 1 attack, 2 die), `+0x24` frame, `+0x28` facing,
`+0x138` frames since the last blow.

- **Frames** (`FUN_00454a00`): the ram is 8 frames of 64 px in **one row**
  per side, the ram pointing up: x `64·frame`, y 8128 for side 0 and 8192
  for side 1. The walk has 6 frames, in a row per facing.
- **Drawing** (`FUN_00454f20`): a juggernaut in its attack animation has its
  facing set to 0 before it is drawn, so the ram always shows that row,
  whichever way it rams. Read with a row per facing, as for the other units,
  the row under the blue ram is the red one.
- **Pace** (`FUN_004571c0`, state 7, once per battle frame): the frame goes
  up by one each frame until it reaches the last one (7) and stays there.
  `FUN_0045ae40` sets the attack animation every frame and, once `+0x138`
  passes `8 ·` the juggernaut's reload (3 in `0x4925a8`), starts a blow:
  the ram sound `0x4a` at the juggernaut, the frame back to 0, `+0x138`
  back to 0. So a blow comes every 25 frames.
- **Hit**: the blow is a shot (`+0x120`) from the juggernaut's own cell.
  `FUN_00455c10` moves it one step a frame and lands it after 4
  (`SHOT_STEPS`), as frame 4 shows. It draws no shot and no impact effect.
  The hit plays `0x38` at the tile (`FUN_00410eb0`).
- **End**: when the tile it rams is no longer intact, the next frame clears
  the order. The frame after that, order byte 8 (`FUN_004571c0`) puts it
  back on walk frame 0. When it has to walk to reach the tile,
  `FUN_0045ae40` sets the walk animation.
- A juggernaut never rams a unit: ordered at one (`FUN_00459c80`, byte 9),
  state 2 of `FUN_004571c0` has no case for type 5 and it does nothing.
- **Where it stands**: ordered at a cell of the doors, it walks towards that
  cell (`FUN_0045ae40` sends it, state `0xc` of `FUN_004571c0` checks each
  step) until its first cell (`+0x180`, the top left of its 2x2) is within
  `2 · 0x492518[type]` halved, 1 cell, of it. The siege AI ("Smash the gate",
  `FUN_0040d3d0`) first sends it to (2, 3) from the corner of the gate's
  block, then has it ram (2, 2), the first door cell. The corner is the gate
  site (`+0x2740`, `+0x2744`, or `+0x274c`, `+0x2750` for a second gate)
  from the building's origin, in cells (`FUN_00408640`, `0x496fb4`). So its
  four cells are the two right under the doors and the two under those, and
  it is drawn on their middle (`FUN_00454f20`, see
  [`EXE_FORMATS.md`](./EXE_FORMATS.md)): centred on the gate, its ram
  touching the doors from in front.

The remake (`RAM_ANIMATION` in `src/game/battle/unit-rules.ts`,
`unitSheets` in `unit-sheets.ts`) plays these frames in the same order: one
row, one frame per battle tick, frame 4 as the blow lands, resting on frame
7 between blows. It differs in these:

- Frames advance once per `BATTLE_TICK_SECONDS` (0.05 s), the tick shots fly
  by, so that the blow still lands on frame 4.
- Ordered at a gate, by the player or the siege AI, it stands where the AI
  puts it (`rammingSpot` in `siege.ts`) when that spot is free and a way
  leads there; the EXE's player order stops at the first cell within reach
  of the cell clicked. If the spot is taken, or for a wall or tower, it
  takes the nearest spot from which one of its cells is next to the target.
- The juggernaut keeps its facing: the EXE's drawing leaves it at 0 (up)
  once the ram stops.
- It stands as soon as the blow that breaks the tile lands. The EXE shows
  frame 4 for two more frames.
- It rams siege equipment too (design choice, see target acquisition), with
  the same frames.

### The siege AI

Addresses of the English build, all **observed** in the code unless marked.
The AI writes a debug line for every choice (`FUN_00407450`); those texts are
quoted here. Unit fields: `+0x180`, `+0x184` its first cell, `+0x188` type,
`+0x18c` state (5 dead). Distances are in cells along the longer axis
(`FUN_00454ed0`). Random rolls are `FUN_00421a40(n)`, 0 to n − 1.

- **Timing** (`FUN_0044af60`, once per battle frame from `FUN_0044b140`,
  only in a Sultan attack): its counter `0x7a0ee8` starts at 1. On that
  first call it sets every unit of its side to berserk (`+0x14` = 2). It
  chooses whenever the counter less one is a multiple of 50; a choice puts the
  counter back to 2, and every call adds one. So it chooses on its first
  frame and every **49 frames** after it.
- **Castle** (`FUN_00407920`): the nearest building that still has a living
  defender on its ground. That ground (`FUN_00407590`) runs from 4 cells
  before the building's corner to the end of its size (tables `0x48e960`
  widths, `0x48e978` heights, by `kind · 6 + style`: fortifications 12, 16,
  19 by 12, 16, 20 tiles, strongholds 22, 32, 42, 30, 40, 50 by 22, 27, 41,
  29, 35, 49). The distance is from the building's corner **in tiles** to its
  units' mean **in cells**. A fortification or stronghold gets the survey
  below; a lone tower its own (`FUN_00408140`, which sends units at it);
  anything else is chosen again. When the castle has no defender left it
  chooses again on the next frame. After 100 tries without a castle it hunts
  our units instead (`FUN_00407aa0`).
- **Method** (`FUN_004076e0`), picked with the castle: from the mean cell of
  its living units to the castle's centre (corner plus half the size table,
  in cells), `dx`, `dy`:
  - `dx < 0` and `|dy| ≤ |dx|`: method 1, the left wall;
  - else `dy > 0` and `|dy| ≥ |dx|`: method 0, the gate (castles have their
    gate at the bottom);
  - else `dx > 0` and `|dx| ≥ |dy|`: method 2, the right wall;
  - else method 3, the back wall.

  A roll of 100 below 10 takes another way: a second roll above 49 takes the
  first of the pairs here, else the second: gate 2 or 1, left 3 or 0, right 3
  or 0, back 2 or 1. Strongholds (kind 3) of styles 3 to 5 always get method 0.

- **Layout** (`0x49771c`, `FUN_00408640`): the AI's tables have one entry per
  layout: 0 to 2 the fortifications (kind 2) of styles 0 to 2, 3 the
  strongholds of style 0 or 3, 4 of style 1 or 4, 5 of style 2 or 5. Those
  last two have two gates; once inside the outer walls they take layout 2 and
  the inner gate. Fortifications of styles 3 to 5 have no layout and no gate
  site: the survey then reads whatever was there before.
- **Survey** (`FUN_00408640`; towers use `FUN_00408140`). From the gate
  corner (the gate site, `+0x2740`, `+0x2744`, or the second one, `+0x274c`,
  `+0x2750`, from the building's origin, in cells), it finds:
  - its living units per type (`0x4976f8`);
  - whether a way leads from (1, 3) to (1, −4) of the corner, from before the
    gate into the castle (`FUN_00422b30`, `0x497750`);
  - whether it is inside the outer walls (`0x497724`, kept until it chooses
    another castle): when fewer than 30% of its units are over 30 cells from
    a point of table `0x46ac70`, which it does **not** add the corner to, or
    when that way leads in and the outer gate's middle door has 180 hit points
    or less (`FUN_004138c0`);
  - whether the gate is shut (`0x49772c`): its door tile has over 180 hit
    points and its doors are not open (`+0x27bc`; for the inner gate
    `FUN_004138f0` and `+0x27c0`). It reads the second gate when inside,
    also in castles that have only one;
  - which siege equipment is in range, by the upgraded column of the reach
    table (`0x49251c[type · 2]`): a catapult or cannon within its entry (5)
    of the doors, (2, 2) of the corner (`0x497730`), or within its entry plus
    3 of a wall's aim (`0x497738` left, `0x49773c` right, `0x497740` back); a
    juggernaut within its entry (1) of the doors (`0x497734`);
  - whether its units are in position (`0x497744`): fewer than 30% of them
    are over 60 cells (`> 0x3c`) from the way in's approach point (tables
    below);
  - whether they are close (`0x497748`): fewer than 30% of them are over 140
    cells (`> 0x8c`) from the castle's origin (its corner · 2, in cells);
  - whether one of our living units stands before the gate (`0x497728`): x
    from corner − 6 to before corner + 13, y from corner + 3 to before
    corner + 10;
  - how many of our units of each type stand in two parts of the castle:
    `0x497060` x from corner − 3 to before corner − 1, `0x497088` x from
    corner − 7 to before corner + 9, both y from the corner to before
    corner + 2. The choice reads only their crossbowmen (`0x497064`,
    `0x49708c`). The survey has a copy of these loops per layout, but every
    layout uses the same rectangles.
- **Choice** (`FUN_0040e1e0`): when the castle has no defender left it only
  asks for another castle. Otherwise it writes " " and "Method 0:" (1, 2,
  3), and while its units are not in position it only moves them closer:
  - **Move closer** (close to the castle; methods 1 to 3 write "Move
    closer.."): every unit walks to the approach point (`FUN_0040de80`,
    `FUN_0040df50`, `FUN_0040e020`, `FUN_0040ddb0`).
  - **Move much closer** (not close; "Move much closer.." for methods 1 to
    3): every unit walks to `corner − trunc((unit − corner) · −0.4)` per
    axis (`FUN_0040e0f0`, constant `0x469038`), 60% of the way to the gate
    corner.
  - Both pass over units in state 1 (walking), state 8, and state 0xb with
    `+0x160` below 80. They reach unit _i_ only when `(i + frame) & 7` is 0
    (frame counter `0x756448`), unless `0x492244` is set. Each move-closer
    clears it; the battle start sets it to 1 (`FUN_0044a4e0`), so the first
    one reaches every unit.

  Then ("We're in position"):
  - **Method 0:** with our units before the gate, "All to the front" when it
    has no swordsmen or knights (`FUN_0040cd50`: every unit to the front of
    the gate, `0x46aca0`), else "Take out those infront" (`FUN_0040d090`:
    swordsmen and knights to the front, every other unit to the waiting
    place; then `FUN_0040d000` and `FUN_0040cdb0` send the crossbowmen and
    cannons there again). Else, with our crossbowmen in the castle and
    crossbowmen of its own, "Shoot the archers" (`FUN_0040d260`, then the
    swordsmen and knights and the cannons wait). Else, if the gate is not
    shut, "Storm in!!" (`FUN_0040cc70`). Else "The gate is closed" (and
    nothing more with our units before the gate, which the first check
    already caught), and: with juggernauts, "Smash the gate"; with no siege
    equipment, "KAMIKAZE!!" (`FUN_0040d380`); else "Shoot the gate". While
    the gate is smashed or shot, swordsmen, knights and crossbowmen walk to a
    waiting place (`FUN_0040ce50`, `FUN_0040d000`); while it is smashed the
    cannons too (`FUN_0040cdb0`), but not the catapults.
  - **Methods 1 to 3:** if that way leads in, "There's a opening"
    (`FUN_0040cc70`); on methods 1 and 2, not 3, followed by
    `FUN_0040d260` without a line when our crossbowmen are in the castle.
    Else "No opening in sight", and in turn: with artillery
    "Shoot the wall"; with crossbowmen "Move archers to tower" (method 3:
    "Archers, Move close"); with juggernauts "Smash the gate"; with no
    siege equipment "KAMIKAZE!" and nothing more; with swordsmen or knights
    "S & K Backup to left" (right, back).
  - **Smash the gate** (`FUN_0040d3d0`): if a juggernaut is at the doors,
    every juggernaut is ordered at (2, 2) of the corner; else they walk to
    (2, 3).
  - **Shoot the gate** (`FUN_0040d4d0`): if a catapult or cannon is in range,
    all of them are ordered at (2, 2); else they walk to (3, 7).
  - **Shoot the wall** (`FUN_0040d5e0` left, `FUN_0040d850` right,
    `FUN_0040dac0` back): "Wall in range" or "Wall not in range". Out of
    range all artillery walks to 4 cells left of the aim (right: 5 right;
    back: 5 above). In range all of it is ordered at the aim, but on a
    stronghold the side walls are two tiles thick: the left aim moves 2 cells
    in while the tile inside it stands, else 4 once the aimed tile is down too;
    the right one 1 cell in, else 3. The back aim does the same downwards (2,
    else 4) in every castle.
  - **Storm** (`FUN_0040cc70`): swordsmen, crossbowmen and knights not in
    state 2 or 6 walk to corner + the inside point (`0x46ac70`, here with
    the corner added); catapults and cannons to 4 cells left of and 2 above
    that. Juggernauts get no order.
  - **Shoot the archers** (`FUN_0040d260`): its crossbowmen not in state 2
    or 6 walk to `0x46adf0` for our crossbowmen in the first part, to
    `0x46ae20` for those in the second, and with both take turns unit by
    unit, starting with `0x46ae20`.
  - **KAMIKAZE** (`FUN_0040d380`): every living unit walks to corner +
    (k, k), k the **x** of the front of the gate (`0x46aca0`) for the layout.
  - Every order goes to every living unit of the type, whatever it is doing
    (`FUN_00407520` sets it walking), unless said otherwise.

  Its tables, from the gate corner, per layout 0 to 5 (cells):

  | Table      | Use                            | 0       | 1        | 2        | 3        | 4        | 5        |
  | ---------- | ------------------------------ | ------- | -------- | -------- | -------- | -------- | -------- |
  | `0x46abe0` | left wall aim                  | −8, −8  | −10, −11 | −14, −13 | −17, −17 | −21, −30 | −37, −37 |
  | `0x46ac10` | right wall aim                 | 12, −8  | 18, −11  | 20, −13  | 22, −16  | 26, −30  | 42, −37  |
  | `0x46ac40` | back wall aim                  | 3, −15  | 0, −20   | 4, −28   | 3, −34   | 3, −46   | 2, −72   |
  | `0x46ac70` | inside point (no corner added) | 3, −3   | 2, −6    | 3, −11   | 3, −12   | 3, −21   | 2, −16   |
  | `0x46acd0` | waiting place at the gate      | 3, 20   | 3, 20    | 3, 20    | 4, 24    | 3, 25    | 3, −90   |
  | `0x46ad00` | swordsmen and knights, left    | −20, −5 | −20, −11 | −25, −13 | −35, −13 | −40, −31 | −55, −37 |
  | `0x46ad30` | swordsmen and knights, right   | 25, −5  | 30, −10  | 35, −13  | 44, −11  | 47, −30  | 63, −37  |
  | `0x46ad60` | swordsmen and knights, back    | 0, −25  | 0, −34   | 0, −40   | 4, −52   | 4, −69   | 1, −92   |
  | `0x46ad90` | crossbowmen, left              | −10, −3 | −11, 0   | −11, 0   | −12, 5   | −12, 5   | −12, 5   |
  | `0x46adc0` | crossbowmen, right             | 16, 0   | 16, 5    | 16, 5    | 17, 5    | 17, 6    | 17, 5    |
  | `0x46ae50` | crossbowmen, back              | −2, −18 | 0, −24   | 0, −30   | 1, −37   | −1, −49  | 2, −74   |
  | `0x46aeb0` | approach, gate                 | 5, 30   | −30, −5  | −30, −5  | 4, 25    | 4, 25    | 4, 25    |
  | `0x46aee0` | approach, left                 | −30, −5 | 35, −5   | 35, −5   | −40, −18 | −40, −36 | −55, −37 |
  | `0x46af10` | approach, right                | 30, −5  | 5, 30    | 5, 30    | 45, −17  | 52, −30  | 65, −37  |
  | `0x46ae80` | approach, back                 | 5, −30  | 0, −40   | 0, −50   | 5, −56   | 7, −73   | 2, −96   |
  | `0x46aca0` | front of the gate              | 3, 6    | 3, 6     | 3, 6     | 3, 6     | 2, 5     | 3, 6     |
  | `0x46adf0` | shoot the archers, left        | −5, 9   | −5, 9    | −5, 9    | −6, 10   | −6, 10   | −6, 10   |
  | `0x46ae20` | shoot the archers, right       | 10, 9   | 10, 9    | 10, 9    | 11, 9    | 11, 9    | 11, 9    |

  Every wall aim lies on a wall tile of its castle, for both styles of a
  layout. Layout 5's waiting place lies far behind the castle. In layouts 1
  and 2 the approach points look swapped between the ways in: the gate's
  lies left of the castle, the left wall's right of it and the right wall's
  before the gate. The remake copies them as they are.

There is no choice to retreat. Attackers without siege equipment before an
intact gate stay there until it opens or they are dead; the remake does the
same.

The remake (`createSiegeSystem` in `src/game/battle/siege-ai.ts`) ports the
timing, the berserk start, the castle, method and layout, the whole survey,
and every choice of `FUN_0040e1e0`: moving closer, the front of the gate,
"Shoot the archers", storming in, KAMIKAZE, "Smash the gate", "Shoot the
gate" and "Shoot the wall" with the waiting places, "Move archers to tower"
and "S & K Backup". It does not write the " " line. It differs in these:

- At a castle without a gate site (fortifications of styles 3 to 5) and
  when no castle has a defender left, idle attackers go for our nearest
  shut gate: siege equipment attacks it, the others wait before it.
- The move-closer orders pass over walking units only: the remake has no
  states 8 and 0xb. Its frame counter counts battle ticks from the start of
  the siege AI. Storm and "Shoot the archers" pass over units that run
  away, for the EXE's states 2 and 6; dying units are left out of every
  order anyway.
- Towers and bridges are never besieged, so a manned tower nearer than the
  castle does not draw the attack; with no manned castle it does not hunt.
- A new castle is chosen at the choice that finds the old one empty, not on
  the frame after it.
- Units already near their place, or walking there, are not sent again.
  The others are, fighting or fleeing or not, and walk there without looking
  for enemies, as in state 1. Units walking to a place spread over the free
  cells around it.
- Inside the outer walls only counts in castles with two gates: one with a
  single gate keeps reading it. What the EXE reads for the second gate of
  such a castle is not traced.
- A saved battle resumes with a new choice of castle and way in. Whether the
  EXE's save keeps the AI's castle, way in and counter is not traced.

## Death and corpses

Checked in the English build with Ghidra 12.2.

- **Dying** (end of `FUN_0045b4d0`): the unit's animation frame (`+0x24`)
  and `+0x138` are set to 0 and it is deselected (`FUN_004580c0`). Its state
  becomes `5`. Its entries in the occupancy table at `0x788324` are cleared,
  so other units walk over the body. Only the side's alive counter goes down
  (`0x7a0f9c` for side 1, `0x7a0f90` otherwise). The total unit count
  `0x5e8730[side]` stays, and **the unit keeps its slot**.
- **Drawing** (`FUN_004559b0`): a separate pass draws only units in state
  `5`. It clamps the frame to the last death frame (`frameCount − 1` from the
  per-type table at `0x7a13b0`) and draws it every frame. There is no timer,
  fade or removal.
- **Nothing removes a corpse during a battle.** Every other state-`5` check
  skips the dead unit: the per-unit updates (`FUN_00457d60`, `FUN_00457e90`,
  `FUN_00457fa0`), orders (`FUN_00459c80`), selection and the sprite passes.
  `FUN_00413cd0` is the `NIGHTOFTHELIVINGDEAD` cheat (registered at
  `0x414240`) and is the only code that turns a dead unit back.
  `FUN_00448cbd` only recounts dead units into the side totals.

So a body stays on the field until the battle ends, and there is no separate
limit on bodies: the most there can be is the number of units in the battle.
The remake matches this with `corpseSeconds: Infinity`.

## Cheats

Checked again in the **English** build (addresses below are English; those
of the Dutch build can differ). All of it is **observed** unless marked.

**Input.** The window procedure hands `WM_KEYDOWN` to the cheat object
(`0x5ea5e0`, `FUN_004145a0` at `0x41d4ef`) only while the mode is paused
(`0x5e9ca8 == 3`, the English twin of `0x5ea908`); the PAUSE key toggles 2 and 3
before that. Hotkeys and orders get nothing then.

- A key outside `A`-`Z` clears the buffer. A letter is appended (the buffer
  wraps to empty once its length passes `0x62`).
- `FUN_00414540` compares the buffer with the 12 codes in table order
  (`FUN_00414490`: -1 none, 0 partial, 1 exact). The first exact match runs
  its handler and clears the buffer. When no code matches even partly, the
  **whole** buffer is cleared, the breaking letter included: it does not
  start a new attempt (`KKAMIKAZE` does not work).
- `FUN_00414490` quirks, ported as they are: an empty side is -1; buffers of
  the same length as the code must be equal, else they are partial when the
  first letters agree; buffers of another length are compared from the
  **second** letter on, so a single letter (any letter) is a partial match of
  every code.
- Each handler loads `audio/extras/NN.wg`, sets the volume to -500 (hundredths
  of a dB; reading `FUN_00424210` as a volume call is **inferred**), sleeps 1 s
  (2 s for `PERSIMONSSON`), then redraws (`FUN_0044ff20`); the redraw/flush
  swallows the next key, usually the PAUSE meant to resume.

| code (table index)          | handler    | effect                                                                                                                                                                                                                                                                                                                                                                 | sample   |
| --------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `SKILLCOMESBYAGE` (0)       | `0x413970` | `unit+8 = 20` for every player unit, dead ones too; the damage factor of 1.25 and the white light start above 15 (`0x455c10`, `0x459ee0`, `0x454f20`), so a veteran is a unit with more than 15 blows or shots                                                                                                                                                         | 01       |
| `ARTILLERYCOMESINHANDY` (1) | `0x413a30` | player units of type 3, 5, 6 become type 7 (cannon), dead ones too, and their HP double is `0x4924c0[DAT_007a1464]`. `DAT_007a1464` is `DAT_007a1448[7]`, the upgrade column (0/1) of type 7 (set at `0x43ee3f` when its upgrade completes), so the HP is the hp table entry of type 7: 270 or 300                                                                     | 02       |
| `LETTHEREBELIGHT` (2)       | `0x413b30` | zeroes the current side's fog grid, 128x128 inside the 2-cell border. `FUN_00450510` turns every 0 into 1 on the next battle tick (`DAT_00492240` is always 1), so what lasts is the whole county as known land: enemies still show only where our units see, and on the minimap by the rule in [`CAMPAIGN_RULES.md`](./CAMPAIGN_RULES.md#spies-fun_004493fc--spiests) | 03       |
| `ARMAGEDDON` (3)            | `0x413bf0` | `FUN_0045b4d0(666, -1)` with the unit as `this`, for every enemy unit (`n .. total-1`)                                                                                                                                                                                                                                                                                 | 04       |
| `NIGHTOFTHELIVINGDEAD` (4)  | `0x413cd0` | player units in state 5: HP double = 1.0, state = 0. Nothing else is reset: the death function had cleared their cell occupancy and the side counters (`0x7a0f90/9c`); whether later code restores them is **not confirmed**                                                                                                                                           | 05       |
| `KAMIKAZE` (5)              | `0x413dc0` | while immortal is off, 666 damage to every player unit; the sample is `06`. While it is on, sample `06b` and nothing else                                                                                                                                                                                                                                              | 06 / 06b |
| `SHATTERTHEFOG` (6)         | `0x413ea0` | 18 dwords from `0x492560` (the sight table, both sides, all types) set to 7                                                                                                                                                                                                                                                                                            | 07       |
| `IAMIMMORTAL` (7)           | `0x413f40` | `DAT_007a1470 = 1`                                                                                                                                                                                                                                                                                                                                                     | 08       |
| `TIMEISOFESSENCE` (8)       | `0x413fd0` | 18 dwords from `0x4924d0` set to 4, zero entries too. That table is the unit's step: `0x4590cc` stores `0x4924d0[type*2 + level]` in `unit+0x48` and multiplies the direction with it (types 2, 4, 8 have 0). The data pipeline calls it `speed`                                                                                                                       | 09       |
| `PERSIMONSSON` (9)          | `0x414070` | seven `FUN_0041b640` lines at x = 160 and y = 100, 140, 160, 180, 200, 220, 240 (the text is in `src/game/screens/cheat-text.tsx`), then the sample and a 2 s sleep. No game state                                                                                                                                                                                     | 10       |
| `STRONGERSTEEL` (10)        | `0x414200` | `DAT_0046b7d8` (armament) + 1, capped at 5                                                                                                                                                                                                                                                                                                                             | none     |
| `BETTERBRICKS` (11)         | `0x414220` | `DAT_0046b7dc` (architecture) + 1, capped at 4                                                                                                                                                                                                                                                                                                                         | none     |

**Damage function `FUN_0045b4d0(damage, attackerIndex)`.** Order of the
checks: immortal and `unit+0x10 == 0` returns at once (so immortal units do
not even react); a dead unit (state 5) returns; then the damage is
`damage - armour`, armour being `0x492440[type*2 + level]` (2 less for stance
2), taken off the HP when positive. So **666 goes through armour**; a unit is
only hit once HP < 0. Every damage path of the original goes through this
function.

**What resets the flags and tables.** Nothing that could be found: the only
writes to `0x7a1470`, `0x492560` and `0x4924d0` are the handlers (the tables
are static data). So in the original the cheats last for the whole process, over
battles and loaded games (a clear read of direct references, not a runtime
check).

**Remake** (`src/game/battle/cheats.ts`), deviations:

- State is per battle, not per process.
- The Pause key toggles pause (a dark veil) and blocks mouse orders. Codes are
  taken in that pause and while the main menu is open over the battle, typed blind as in the
  original. Modifier keys alone do not clear the buffer, and nothing
  is taken from a text field.
- The blocking `Sleep` is skipped; `PERSIMONSSON` shows its text for 2 s over
  the paused battle. Its font cell (15) and the left alignment at x = 160 follow
  `FUN_0041b640` as the other screens do; which of the two fonts the EXE
  passes was not checked.
- The sample plays at -5 dB on the sfx path (`extras/NN.wav`).
- Immortal is the engine rule `invulnerable`, which `hit()` honours, so every
  hit of the remake is covered. 666 is applied without subtracting armour; no unit has
  more than 300 HP, so the result is the same. Their death
  effects (the impact on a destroyed gun) start when the battle resumes.
- `TIMEISOFESSENCE` sets speed 4 on every unit and on units made later,
  without touching the shared tables, so every unit walks 80 px/s.
- `SHATTERTHEFOG` sets sight 7 on every unit and on units made later, without
  touching the shared tables.
- `LETTHEREBELIGHT` marks the whole grid known land, as the original ends up
  (the remake's fog has no border); enemies still show only where our units see.
- A revived unit is a living unit again (selectable, in the count, occupying its
  cell: the remake derives occupancy from the living units, so it may overlap a
  unit that walked onto its corpse).
- `STRONGERSTEEL` / `BETTERBRICKS` raise the campaign level at once (capped at
  5 and 4), so a save made after them keeps it. The armament column of units
  already fighting does not change (the original only changes `0x7a1448` when an
  upgrade completes); the next battle uses the new level. A test scenario has
  no campaign: the codes play no sample and do nothing else.

On a machine with no sound device, a cheat crashes the game: the sample player
(`0x4241a0`) does not check for a null DirectSound object (`0x6f0848`).

## Other notes

**Music.** Tracks 2–8 of the CD are Red Book audio, played through
`mciSendString("play cdaudio from N to N+1 notify")`.

- The window procedure answers `MM_MCINOTIFY` with any status other than
  `ABORTED` by replaying the current track, so the music loops.
- The CD volume is found via `mixerGetLineInfoA` with
  `MIXERLINE_COMPONENTTYPE_SRC_COMPACTDISC` and faded with `auxSetVolume`.

**Paths.** Install paths come from `HKLM\SOFTWARE\ComputerHouse\Dracula`
(`InstallPath`, `SourcePath`). The CD check (`0x41d5f0`) looks for a drive
labelled `Dracula`.

**Text.** All in-game text is in `.data`, referenced through pointer tables and
`push imm32`. It is drawn either with `Book Antiqua`
(`CreateFontA` at `0x41db97`, cell height 15) or with the bitmap font in the
`.ART` sheets.

**Screen layout.** In battle the map view starts at screen x = 160 (the left
panel is 160 px wide), and one cell is **20 px** on screen at 640×480.
