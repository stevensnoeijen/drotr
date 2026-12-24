# Weekly campaign rules from DRACULA.EXE

What `endWeek` (`src/game/campaign/state.ts`) takes from the English EXE's end-of-week code `FUN_0043ebfb`, and
what is still our own design. **O** = observed in the code, **I** = inferred meaning. Addresses are the EXE's
virtual addresses; the Ghidra pseudocode is regenerated with REA, not committed.

Per county `c` the EXE keeps its owner at `0x6f0fe4 + c * 0x7d7c` (0 = player, 1 = Sultan, O): there are no other
owners, so no boyar counties and no fights that do not involve us.

## Order of the week (O)

Victory check (the game is won here, when no county is the Sultan's), the **graph** point (below), market reset, research, construction, training, **income** (each county's gold, material, food and
men into its owner's treasury, unconditionally), week + 1 (52 weeks, then the year, starting at 1456), spies
`FUN_004493fc`, **Sultan AI** `FUN_0043e7e7`, arrivals `FUN_0044049b`, Sultan upkeep `FUN_0043df91`, healing,
**our food upkeep and desertion**, random events. The Sultan moves in the *new* week.

## Constructions (`FUN_00433843`, `FUN_0043ebfb`, `FUN_00448997`) — `construction.ts`, `state.ts`

- Starting a new building (`FUN_00433843(2)`) pays gold `0x750f70` and material `0x6f0d20[kind * 42 + style]` at once
  and sets the county's counter `0x751398 + county * 12` to 1 (O). Each end of week adds 1, and the work is done once
  the counter is over the weeks `0x74f988[kind * 42 + style]`: a building of W weeks stands after the W-th end of
  week (O). The remake counts from 0 and finishes at W.
- `FUN_00448997(county, kind, style, site, 0)` places it. It refuses a bridge within 4 tiles of another bridge, a
  tower on the site number of a tower of the same style, and a castle on the site number of any fortification or
  stronghold (O); the caller ignores the answer. The site list of the Constructions tab (`FUN_0042f249` mode 2) never
  offers a site it would refuse: no two bridge sites in the county files are within 4 tiles of each other unless they
  share the tile, and mode 2 already counts a tower site as taken by a tower of any style. Only one job runs per
  county, so the remake places the building without a second check (I).
- Income: a new fortification multiplies all four incomes of its county by 1.05, 1.07 or 1.1 (styles 0..2), a new
  stronghold by 1.2, 1.32, 1.4, 1.25, 1.35 or 1.45 (styles 0..5), rounded to the nearest (O, see
  [`EXE_FORMATS.md`](./EXE_FORMATS.md)). The new income counts from the same week's income on. Bridges and towers
  multiply by the factor the week has reached: 1.0, or that of a castle finished the same week in a county with a
  lower id (O). Upgrades and repairs leave the income alone (O).
- Only a new fortification or stronghold queues the "Building completed!" message (O).
- Upgrade (`FUN_0042f249` mode 1): a fortification or stronghold can become a dearer architecture of a later style,
  or a fortification a stronghold, where its site number has room for it (O). Gold, material and weeks are each the
  price difference times 1.25, truncated toward zero (`upgradeCost`): fortification 0 to 1 costs 312 gold, 62
  material and 2 weeks, fortification 0 to stronghold 5 costs 2812, 562 and 23 (O). Only the gold has to go up, so
  stronghold 1 to 4 (-93 material) and 3 to 4 (-18) pay material out, and a cancel takes it back (O). The counter
  `0x751394 + county * 12` runs as for a new building, and once it is over the weeks `FUN_00413940` rebuilds the
  castle in place as the new architecture (O). See [`EXE_FORMATS.md`](./EXE_FORMATS.md) for the addresses.

## Sultan attacks (`FUN_0043e7e7`, `FUN_0043e261`) — `sultan-ai.ts`

- A county of his that borders a county with another owner may attack, in random order (`FUN_0043e71e`: each pick
  is removed from the pool). Its target is the first adjacent county of ours in another random order (O).
- Strength = sum over units of a weight: swordsmen and crossbowmen 1, knights 3, catapult 4, cannon 5, the rest
  (juggernaut, spy) 2 (O). `A` is the attacker's county, `D` the target's.
- `p = 0.75 A / (0.75 A + D)` (constant at `0x4691c8`); one week in five (`rand(100) < 20`, rolled once per week)
  `p` is 1 (O).
- Chance in percent = `max(5, 5 p + weeksSinceAttack)`; `0x752210` goes up once a week and resets when an attack
  passes the checks below (O). Needs `A > 0`.
- Size = `trunc(A * (rand(5) + 3) / 10)`, so 30% to 70% of the county's strength (O: `fdiv` by 10.0 at `0x4691d0`).
  *The research comment on the issue read this as `A / (rand(5) + 3)`; the disassembly at `0x43eb6f` says otherwise.*
- `FUN_0043e261` checks (O): none before week 7 of the first year; one attack per target; size over 15. In the
  first year the size is then capped at 15 before week 20 and at 40 from week 20 on.
- Who goes (O): a county only attacks when it holds a juggernaut, catapult or cannon. Armies are drawn at random
  until the size is spent: roll under 25 a group of five swordsmen (cost 5), under 50 five crossbowmen (5), under
  70 a knight (3), under 80 a juggernaut (2), under 90 a cannon (5), else a catapult (4). One juggernaut is always
  added. The pools come from the county's army records (`0x6f4ecc`): 5 per group of swordsmen or crossbowmen, 3 per
  knight, 1 per juggernaut, 4 per catapult, 5 per cannon, and a draw takes 1 from its pool, so one record can be
  drawn several times.
- **His county keeps what it sends** (O, English build): each army drawn goes through `FUN_0044889e`, which first
  calls `FUN_004472c9` to take it out of his county. That only removes a record of the army's kind whose destination
  (`0x6f6e0c`) is the target county, and with no such record it removes nothing, neither the record nor its battle
  units. Nothing writes the destination of his records (the only writes copy a neighbour's when the list shifts), so
  it is 0 for all of them: unless the target is Braila (county 0), his county loses nothing. `FUN_00444855` then adds
  the army to the target as new records and new battle units, so an attack copies his armies instead of moving
  them. *This corrects the earlier reading that the pool lets him send more than the county holds: no draw takes
  anything away.*
- **Spies from the swordsmen's pool** (O, English build): the drawn counts are an array for kinds 0..7 at `ebp-0x4c`
  with the pools right after it, swordsmen's first at `ebp-0x2c`. The sending loop runs from kind 8 down to 0
  (`0x43e523`) and reads kind 8's count from `ebp-0x2c`, so before the real armies it sends that many spies: 5 per
  group of swordsmen in the county, less the groups drawn (12 groups, 3 drawn: 57 spies). For each, `FUN_004472c9`
  finds no spy record of his to remove (the destination rule above, and his garrisons hold no spies), so his county's
  list is untouched. `FUN_00444855` adds a kind-8 record to the end of the target's list of the Sultan's units
  (`0x6f4ec8` / `0x6f4ecc`) and makes no battle unit, as kind 8 has no case there.
  - They do nothing in the battle: battles are started and weighed from battle units (`0x5e8788` in `FUN_0043ebfb`,
    `FUN_0043e7e7`). They are not spies of his either: `FUN_00449e9d` only folds the kind-8 records of our own list
    into a spy count. Garrison points (`FUN_0041a6d0`), `FUN_0043df91`, `FUN_0043db0d`, `FUN_0043d6cd` and his
    attack pools all skip kind 8.
  - If he takes the county, the records become part of his army there. Our spies' army report (spy level 2 and up,
    `FUN_00437d89`) counts kinds 0..8 of his list, so it shows a spy icon with their number, until he raises that
    county's garrison anew (`FUN_0041a6d0` empties the list). What happens to them after a battle we win is not
    known (see the open question on unit lists in [`EXE_FORMATS.md`](./EXE_FORMATS.md#open-questions)).
- **Still our design:** we send only what the county has, and those units leave it. Arrival is immediate (no march
  time). His attacks bring no spies (`DIFFERENCES.md`, Known gaps).

## Sultan garrisons (`FUN_0043e597`, `FUN_0041a110`, `FUN_00417180`) — `garrison.ts`, `sultan-ai.ts`

- Garrison points: swordsman 1, crossbowman 1, knight 3, juggernaut 2, catapult 4, cannon 5 (`FUN_0041a6d0`, O).
- From week 4 (`week > 3 || year > 1456`) one county a week, round robin from county 0 (`0x752214`), is looked at.
  When it is his and borders one of ours its garrison is cleared and raised anew to
  `now + trunc((target - now) * 0.25 + 1)` (constants `0x4691b8` = 0.25, `0x4691c0` = 1.0, O). Targets are the
  `0x48eb60` table, extracted into `gamedata.json` as `sultan.garrisonTarget`:
  `[300, 130, 70, 180, 220, 300, 400, 300, 1500, 90, 250, 200]` by county id. No gold cost anywhere (O).
- New game (`FUN_004152d0`, O): Fagaras 10 (special opening, see `newGame`), Rasova 400, the rest `100 + rand(80)`
  points. These are the real sizes; the old 1/6 browser scaling is gone.
- Raising a garrison (O): a county with buildings puts 40% in groups at its camp spots and 60% in its buildings,
  one without puts everything in the field. The camp spots come in four classes (record at `0x5e7740`, four counts
  at +0..+0xc, read by `FUN_00414db0`), and `FUN_0041a110` weighs a camp 1, 2, 4 or 6 by its class: with
  `total = n0 + 2*n1 + 4*n2 + 6*n3` (1 if there are no camps) every camp gets `floor(field / total)` times its
  weight, plus what the camp before could not spend. What the division leaves over, plus the last carry, goes to a
  random camp of the first class that has any. A county with no camps spends nothing in the field. Each field
  group gets a random mode 0..5 and the points it cannot
  spend carry to the next group. Modes: 0 groups of five swordsmen, 1 crossbowmen, 2 five of either, 3 knights, 4 a
  mix (infantry, knights, juggernauts, artillery), 5 artillery plus an infantry half.
- **Still our design / not ported:** the building share is split evenly, kind 0 posts use mode 2 and kind 1 mode 1 (O),
  strongholds and fortifications use mode 4 (I) instead of their own spread over cells.

## Upkeep (`FUN_0043ebfb`, `FUN_0043df91`) — `upkeep.ts`

- Our food: every army costs 1 food a week for types 0, 1 and 8, 2 for types 3, 5, 6, 7 (O). An army is one record:
  a group of five swordsmen or crossbowmen, one of anything else.
- Armies are charged in county order, kinds ascending. Once food is 0 or less each charge rolls `rand(100) < 50`
  and one army deserts (message `0x23`) from a random county that is not the Sultan's and has an army: its first
  record (lowest type). **The first desertion ends the whole week's charging** (the jump at `0x43f877` lands after
  the loop, not at the next county). *The research comment said "once per county iteration"; it is once a week.*
  Food may go negative.
- The Sultan pays 1 gold per army of types 0, 1, 3, 5; types 6 and 7 are free. He has no food upkeep and nothing
  deserts (O).
- Every unit, ours and the Sultan's, heals 10% of its full hit points a week, up to the full (`hp += 0.1 * max`, O):
  `max` is the hit points of its type at its current level (`0x492488[type * 2 + 0x7a1448[type]]`). See
  [Wounds and veterans between battles](#wounds-and-veterans-between-battles-fun_0043ebfb-fun_00446db0-fun_00441d4b-fun_0044546c--unit-conditionts).

## Council graph (`FUN_0043ebfb`, `FUN_0041cd60`, `FUN_0041bed0`)

- The graph buffer `0x6f0a00` holds 5 series (stride `0x28` ints) of 20 points, each point an (x, y) pair (O).
  `FUN_00416e10` zeroes it for a new game, and the save files keep all 800 bytes (`FUN_00416230`, `FUN_00416880`).
- Each end of week, right after the victory check and before research, training and income, every series shifts
  one point left (1..19 to 0..18) and point 19 becomes the resource's value `0x5e8760[r * 2] / 10` (O). So the graph
  is a fixed window of 20 weeks, newest at the right, showing the resources as they stood when the week was ended.
- `FUN_0041cd60` draws each series that is switched on with `FUN_0041bed0`: negative points become 0, x steps
  `width / 20`, and y is scaled by `height / max` over the series' 20 points (`height` when the max is 0), so every
  series has its own scale with 0 at the bottom (O). The line is smoothed before it is drawn (O):
  the points are padded to 5 copies of the first point, then points 2..19 (the copy loop starts at index 2, so
  point 1 never reaches the curve), then 5 copies of the last; for each window of 5 padded points and sub-step
  `j` in 0..9 a segment runs from sub-step `j` to `j + 1`, each end being `Σ kernel[|j + 10 (m - 2)|] · point[m]`
  (`m` in 0..4, kernel index 20 and up is 0) with x scaled by `width / 20` and y as above, truncated to whole
  pixels, and drawn with `FUN_0041bd90`. The kernel is 20 doubles at `0x46fb18` (`FUN_0041beb0`): 0.666, 0.657,
  0.63, 0.59, 0.538, 0.479, 0.414, 0.348, 0.282, 0.221, 0.166, 0.121, 0.085, 0.057, 0.036, 0.02, 0.01, 0.004,
  0.001, 0. Each window sweeps its segment backwards over `[w + 1, w + 2]`. The caller passes the box
  left + 2, top, right + 0x11 and bottom; the remake keeps its own box (`graphCurve` in `graph-curve.ts`).
- No message is queued: ending the week only updates the resource panel and the graph. The Accounts scroll shows
  the week's event and report messages only.
- Remake: `GameState.history` keeps the last 20 weeks (whole values, saved with the game); `graphSeries` in
  `council-view.ts` pads it with zeros and divides by 10 when drawing.

## Damage to buildings after a battle

In battle every wall, tower and gate tile has its own hit points (see
[`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md#walls-towers-and-gates)). Each building record keeps them, and a damage
counter at +0x27c8 that every hit adds its whole damage to (`FUN_00410eb0`), with the game's saves (O, see
[`EXE_FORMATS.md`](./EXE_FORMATS.md)). So a breach stays open, and a broken gate stays broken, from one battle to the
next until the building is repaired.

- Remake: `CountyState.damage` keeps, per building, the counter (`total`) and the tiles below 255 hit points
  (`tiles`); the battle starts from them and hands back both (`structures.ts`). Buildings never hit are left out.
- Repair (`FUN_0042f249` mode 0): only a building with damage can be picked. Its share is the counter over its
  strength (`0x48e990`; 1 for bridges and towers, which have none), and gold, material and weeks are each
  share × price × 1.1, truncated, at least 1 (`repairCost`). It takes those weeks and, done (`FUN_00413920`), clears
  the counter and puts every tile back to full (O).
- Upgrade (`FUN_0042f249` mode 1) does not look at the damage, and the finished upgrade (`FUN_00413940`) builds the
  record anew through `FUN_0040f1b0`: counter 0, every tile at full. A damaged castle can be upgraded instead of
  repaired (O).
- The counter has no cap: hits past what a tile has left count in full, so a castle beaten down hard costs more to
  repair than to build. A destroyed tile takes no more hits, and the tiles a collapse shakes or a broken gate takes
  down with it add nothing. A hit on an end of the wall over a gate strikes its middle too, which counts; the doors
  taking the hit door's hit points does not (see the battle engine notes, walls, towers and gates).
- Saves from before the counter (which kept 1 damaged or 2 ruined per building) read those as `legacy`: half or all
  of the strength, and all the building's tiles damaged or destroyed, until its next battle or repair (design).

## Troops' places between battles (`FUN_0044a4e0`, `FUN_00448cbd`, `FUN_004415b1`) — `state.ts`, `garrison.ts`

The EXE keeps every county's units as battle unit records (`0x190` bytes, the same record the battle runs on): a
pointer per county at `0x5e87c8` and a count at `0x5e8700`, written whole with the game's saves (`FUN_00416230` /
`FUN_00416880` → `FUN_0045c7e0`), cell `+0x180`/`+0x184` included (O, English build). So a battle in a county is fought
with the units already standing there:

- **Start** (`FUN_0044a4e0`, O): each unit stands on its kept cell. A unit whose cell is blocked or taken (for a large
  unit, any of its 2x2 cells, or one on a tower) moves to the nearest free one (`FUN_0044aa90`, searching growing
  squares around it; `FUN_0044abc0` for a large unit).
- **End** (`FUN_00449017` → `FUN_00448cbd`, O): the dead (state 5) are dropped from the county's list; the living keep
  the cell they stand on, for the next battle there and in saves.
- **A unit joining a county** (`FUN_00441d4b`, trained or arriving; placed by `FUN_004415b1`, or `FUN_00441969` for
  the large ones, O): arriving from a neighbour in a county not ours, it stands at the entry cell for that neighbour
  (`FUN_00424e61`'s table, see [`EXE_FORMATS.md`](./EXE_FORMATS.md)). Trained, or arriving in a county of ours, it
  stands in the courtyard of one of the county's strongholds or fortifications, at an offset per kind and style:
  going through the buildings, it takes each one whose kind and style are both at least those of the one taken before,
  so a stronghold (kind 3) before a fortification (kind 2) of the same style or lower. With neither, it stands at a
  point set per county (`0x48eaf8` / `0x48eb28`).

So attackers come in at the entry cell and our defenders start where the last battle there left them, the new ones
at the castle. The Sultan's attackers do not stay there: on the first frame of the battle the siege AI puts them down
near the castle (`FUN_0040e820`, see [Battle engine](./EXE_BATTLE_ENGINE.md#the-siege-ai)).

- Remake: `CountyState.positions` keeps, for a county of ours, the top-left cell of each of our units that lived
  through the last battle there, its kind, whether it held its post and its stance (`battleResult` in `outcome.ts`),
  which the next battle there starts it with. A county
  we take keeps those of the army that took it; one we hold, those of the defenders; one the Sultan takes, none.
- Our army counts units per kind, not per unit. The next defence (`placeDefenders` in `garrison.ts`) gives each unit
  of a kind the next kept place of its kind, so when units fell or left since, the last places of their kind stay
  empty (design). Units beyond the kept places, trained or arrived since, join at the castle like a defending army
  (`defendPoint`: the first fortification, else the stronghold, at its middle), not quite where `FUN_004415b1`
  puts them. With no place used at all (nothing kept: an older save, a county taken with "auto"), the army is
  placed as a garrison (towers, camps and the castle), as before.
- A battle resolved with "auto" keeps no places: a county we hold keeps the ones it had, a county we take has none
  (design).
- The Sultan's units are still placed anew in each battle (`garrisonArmy`, `placeArmy`).
- Once both armies are placed, every unit goes through the EXE's start check (`settleStartSpots` in
  `start-spots.ts`): big units step off towers and wall walks, and any unit off a blocked or shared cell.

### Visiting a county (`FUN_004496c9`, `FUN_0044b8d0`, `FUN_00449017`) — `state.ts`, `battle-screen.tsx`

A visit and a battle are the only things that move the kept places; moves away, training and arrivals only remove or
add records (O, English build).

- **Entry** (`FUN_004496c9`): I in the council (`FUN_0043cc3a`, unless a message or the help screen is up), or a
  second click within 500 ms on the same county (`FUN_004405d5`, `0x75145c`), not after a click that sent troops
  (`0x7521c8`). It runs only when the selected county (`0x5e87bc`) is ours, with or without troops. It plays council
  voice `0xe`, sets game mode 2 and the visit flag (`0x58fcd8`, battle object `0x58fcd0` + 8), and folds our spies
  there into the spy count (`FUN_0044a0b5`), so no spy takes the field. Hovering a county of ours writes "Double click
  to visit" on the help's second line (`FUN_004407bf`).
- **Selection kept**: the selected county is the global `0x5e87bc`, not part of the council's own state, so the
  council opens on the same county after a battle or a visit. The remake keeps it in `App` while the council is
  unmounted, and resets it on a new or loaded game. Inferred from it being a global; the EXE's writes to it were not
  traced.
- **Set-up** (`FUN_0044b8d0`, then `FUN_0044b140` → `FUN_0044a4e0`): selections cleared, the camera on the first
  living unit of ours (or at (0x3a, 0x3a) with none), every unit on its kept cell, the county's land all known, its
  battle music.
- **In the visit** it is the ordinary battle screen with all its orders and no enemies. The flag turns off the end
  check (`FUN_004543e0` returns at once). Esc opens the main menu, Continue comes back.
- **Council button** (panel (0x27, 0x136), no hotkey, `0x44c0b4`): ends the loop with game mode 1 at once.
  `FUN_00449017` runs `FUN_00448cbd` (the living keep their cells, the dead are dropped) and, with the flag set, skips
  the whole outcome: no owner or fog change, no game-over check, no film, no question. **Leave** asks "Leave? Y/N" as
  in a battle; on Y the loss roll is 0 with no enemies and the visit ends the same way.
- **Saves** keep the game mode and the flag, so a save made in a visit loads straight back into it.

- Remake: `GameState.visit` is the county visited (`startVisit` / `endVisit` in `state.ts`); `inBattle` counts it, so
  Continue, Load and the autosave reopen it. The battle runs with `visit` set: no enemy, the kept places, no end
  check, the Council button. `endVisit` writes back the places, records, building damage and survivors, keeping the
  spies, with no log, message or game-over check. A visit's snapshot is marked and resumes only as a visit.
- The council's I and double-click (two clicks within 500 ms on the same county) start it as in the EXE. I no
  longer opens the Information tab, a key the EXE does not have. With no unit of ours the camera starts on the
  middle of the map.

## Wounds and veterans between battles (`FUN_0043ebfb`, `FUN_00446db0`, `FUN_00441d4b`, `FUN_0044546c`) — `unit-condition.ts`

A unit's record (see above) also holds its health (`+0x178`, a double) and its blow counter (`+8`, which makes it a
veteran above 15, see [`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md)). Both stay with the record for as long as the
unit stays in its county (O, English build):

- **End of a battle** (`FUN_00448cbd`): the dead are dropped, the living keep their records as the battle left them,
  hurt and with their blows. A side that took the county keeps its own; a side that left the battle goes elsewhere
  (below).
- **Each week** (`FUN_0043ebfb`): every unit of every county heals a tenth of its full hit points (Upkeep, above).
- **Joining a county** (`FUN_00441d4b` for ours, `FUN_00444855` into a county of the Sultan's, `FUN_004463ad` for an
  army that left a battle): the unit gets a new record from `FUN_00456630`, which sets the counter to 0 and the health
  to the full hit points of its type. Nothing is carried over from the county it came from, so **every army that
  marches arrives fresh**: ours moving between our counties or attacking (arrivals `FUN_0044049b` → `FUN_004487a5`),
  the Sultan's attackers (`FUN_0043e261` → `FUN_0044889e`), and an army that fell back after a battle
  (`FUN_0043c9b0`). Trained units are new records too.
- **Leaving a county**: the records that go are the first of their type in the county's list, whether the units
  march (`FUN_00446db0`), desert (`FUN_0043e18f`) or fall to an event (disease, wells, courtesans, the knights' duel:
  `FUN_0044546c`). The Sultan's attackers do not leave his county at all (`FUN_004472c9`, see Sultan attacks). New
  records are added at the end of the list, so the first are the oldest.

Remake: `CountyState.conditions` keeps, per kind in that order, each unit's health as a share of its full hit points
and its blow counter; units past the end of the list are fresh, and a county of fresh units keeps none. A battle
deploys the county's units with them (`conditionPool`: the next unit of a kind that is placed takes the next record),
and `battleResult` hands the survivors' back in the order they were deployed. Attackers always start fresh.

- Every move is an order for the end of the week (`FUN_00440107`), into a county of ours as much as an attack: the EXE
  has no immediate moves. The order takes the records of the units that leave with it, so calling units back
  (`cancelOrderUnits`, a click on a moving icon) puts them back first. A second move between the same two counties
  joins the order already there.
- At the end of the week (`FUN_0043ebfb` -> `FUN_0044049b` -> `FUN_004487a5`), after the Sultan's turn, our troops move
  into our own counties (`FUN_00441d4b`), where they arrive fresh; the other orders attack (`FUN_00444855`).
- **A week the Sultan attacks the county they march into:** his attack is set up first (`FUN_0044889e` ->
  `FUN_00444855` puts his units in the target's list), and ours then join the same list (`FUN_00441d4b`). The battle
  is fought later from the county's list, so the troops that arrived fight in the defence, and the survivors stay
  there. (From the call order in `FUN_0043ebfb` and these functions; the battle start itself was not decompiled.)
  The remake sets the pending battle's defenders once our moves have arrived.
- **Design:** the health is kept as a share, not in hit points, so a hurt unit's hit points go up with its type's
  full hit points when the armament level raises them; in the EXE they stay and heal up to the new full. A unit
  deploys with its share of its full hit points rounded, at least 1 (`startingHp`); the EXE keeps the fraction.
- Saves from before (veterans per kind and one mean health per county) give the first veterans of each kind a counter
  of 16 and every unit the county's health; the attackers of a battle waiting in such a save start fresh.

## Saves and the autosave — `save.ts`

The EXE writes a save in one place only, the Save panel's confirm (`FUN_0041f570` → `FUN_00416880`, which writes
`Saves\<name>.<slot>` through `SaveGame.tmp`, O). There are 8 slots, 0 to 7, and `DAT_005eb32c` holds the next free
one (O). It never autosaves. Continue (`FUN_0041e610` case 0) only resumes the game still in memory (`DAT_0046ff54`).
The Save item's flag `DAT_005eb694` is set by New game, Load (`FUN_0041f1c0`) and Continue, and cleared when the game
ends (O); `canSaveGame` follows it.

**Saving in a battle.** Esc in a battle opens the main menu with the Save item as enabled as in the council
(`DAT_005eb694` is only cleared when the game ends), whatever the battle, a Sultan attack on one of our counties
included. The save (`FUN_00416880`) writes the game mode to go back to (`DAT_0046ff58`, 2 = battle mode), every
county's unit records whole through `FUN_0045d140` (cell and route included, see `EXE_BATTLE_ENGINE.md`) and the battle object's own fields
(`FUN_004548a0`). Load (`FUN_0041f1c0`) reads it all back (`FUN_00416230`) and then, like Continue, sets the game mode
to `DAT_0046ff58` (`FUN_0041f180`), so a save made in a battle loads straight back into that battle as it stood (O).

- Remake: the same. Esc stores the battle as it stands in `GameState.battleSnapshot` (`snapshot.ts`), the Save panel
  writes it with the game, and loading a game with a pending battle opens the battle screen, which resumes the
  snapshot of that county. The snapshot keeps units' places, health, facing, stance, post and rank, the bodies, the
  fog, the camera, the gates and the hit walls, but not orders, targets or routes: units resume idle in the middle of
  the cell they were in (see `DIFFERENCES.md`).

**Autosaving is a design choice**: in a browser a reload or a closed tab loses the game, which quitting the EXE never
did by accident. The saves live in `localStorage`, still 8 slots, and slot 0 is the autosave:

- It is written on every campaign change (`update` in `app.tsx`) and every 15 s in a battle, with a snapshot of the
  battle (`battle-screen.tsx`). Test scenarios are never autosaved.
- In the council and the battle, COUNCIL.ART's hourglass (the one a unit in training runs, `FUN_00434725`), drawn at
  60% of its size so it stays out of the way, stands in the bottom right corner (`autosave-indicator.tsx`). Each autosave runs its sand through in under a second; hovering
  it tells when the last autosave was. It is not there with the Autosave option off or in a test scenario.
- The Options screen has an "Autosave" switch, on by default and stored with the sliders (`settings.ts`); OK, Cancel
  and Default treat it as they treat the sliders, and Default turns it on. It is drawn from the panel's own art: a
  short piece of a slider's frame with the slider knob at the left (off, dulled) or right (on) of its groove, level with
  the Scroll speed row, and labelled in the uncial gold of the painted labels. When it is off nothing is written to
  slot 0; slot 0 keeps its last autosave, still loads, and stays read-only on the Save panel.
- The Load panel labels slot 0 "Autosave" with the date and time it was made ("12 Dec 14:05") and the game's name, and loads it like any slot.
  The Save panel cannot write over it, so manual saves take slots 1 to 7; it picks the first empty one by default.
- Continue resumes the game in memory. A fresh page or a reload starts with slot 0 in memory, so Continue goes on from
  the autosave, in the middle of a battle from its last 15 s snapshot. Continue sets the Save flag as in the EXE.
- Before slot 0 held it, the autosave was a separate `drotr:save:auto` entry. On start-up it moves into slot 0 once and
  is removed (`migrateAutosave`). A manual save in slot 0 first moves to the first free slot from 1 to 7; with none
  free, the manual save stays and the old autosave is dropped.

## Spies (`FUN_004493fc`) — `spies.ts`

A county record keeps our spies stationed there at `0x6f103c` and their spy level at `0x6f1040` (stride `0x7d7c`, O).
The level is 0 none, 1 resources, 2 army, 3 buildings, 4 map; the Information and Constructions tabs read it (see
[`EXE_FORMATS.md`](./EXE_FORMATS.md)).

- **Posting a spy** (O): spies travel as spy units (kind 8) like any army. The weekly pass `FUN_004493fc` first calls
  `FUN_00449e9d` on each of the Sultan's counties, which takes every kind-8 record out of our unit list there
  (`0x6f1044` / `0x6f1048`) and adds one to `0x6f103c` for each.
- **Each week, per county of the Sultan with spies** (O): every spy rolls `rand(100) < 5` to be caught (`< 2` once the
  spy upgrade `0x7a1468` is set, which armament level 5 does in `FUN_0043ebfb` together with the cannon's `0x7a1464`);
  the first catch queues message `0x24` and ends the rolls, so one catch a week at most. Then the score is
  `3 * spies` (only with the upgrade) plus `1 + rand(6)` per spy: 6-8 reaches level 1, 9-11 level 2, 12-14 level 3,
  15 and over level 4. When that is above the current level the level goes up **one** step and queues `0x25` to `0x28`
  (resources, army, buildings, map).
- **The map report** (O): the step from 3 to 4 also sets all of the county's battle fog grid (`0x756450 + county *
  0x4204`, 130x130) to 1, "land known". That is all the survey map does; it is the same state our own counties start
  a battle in (`FUN_0044a4e0`) and a county we have won keeps (`FUN_00449017`).
- **A caught spy is lost** (O): the message's effect runs when the player clicks it away (`FUN_00433d9b` calls
  `FUN_00433747`): the county's spy count goes down by one (not below 0), and when that was the last spy the level
  goes back to 0. The fog grid stays known.
- **Our own counties** (O): spies at home are kind-8 records in the county's unit list and never take the field
  (`FUN_00441d4b` makes no battle unit for kind 8). Before a battle (`FUN_00433747`), a visit to one of our counties
  (`FUN_004496c9`), a save (`FUN_00416880`) and Esc to the main menu (`FUN_0043cc3a`), `FUN_0044a0b5` folds them into the county's spy count
  with `FUN_00449e9d`. Opening the council (`FUN_0043c9b0`) and every weekly pass (`FUN_004493fc`, for every county
  that is not the Sultan's) unfold them again with `FUN_0044a050`: one `FUN_00441d4b(-1, county, 8)` per spy, and the
  spy level back to 0.
- **Spies in a county of ours that is attacked** (O): they are folded into the spy count before the battle
  (`FUN_0044a0b5`, which like the council's unfolding only takes counties with owner 0), and the battle's end
  (`FUN_00449017`) leaves the count alone. **A county we hold** gets them back as spy units when the council opens
  (`FUN_0043c9b0` -> `FUN_0044a050`). **A county we lose** is no longer ours then, so they are not unfolded: they stay
  as spies stationed in the Sultan's county, at spy level 0, and report from the next weekly pass. That holds when we
  leave the battle too: only the county's unit records fall back.
- **Spies in a county we conquer** (O): winning the battle (`FUN_00449017`) only changes the owner and leaves the spy
  count alone. The council opens right after the battle (`FUN_0043c9b0`), and `FUN_0044a050` turns those spies into
  spy units of ours in the county just won and clears its spy level. **They join its garrison**; nothing is lost.
- **The spies' map in a battle** (O): the battle draws every unit with `FUN_00454f20`. A unit on a fog-2 cell
  (unexplored) is not drawn at all. An enemy on a fog-1 cell (land known, out of our units' sight) never gets its
  sprite, but it does get its dot on the battle minimap (`FUN_0041bc50` at `0x10 + cell / 2`), unless the county is
  not ours and its spy level is below 3, or `0x7a0ee8` is 1 (the opening frame of a Sultan attack, until the siege AI
  `FUN_0044af60` first runs). So the help text is right: with the buildings report (level 3) enemy troops show on the
  minimap on known land, and with the survey map (level 4) the whole county is known, so the minimap shows them all
  from the start. In our own counties (owner 0) the minimap always shows every enemy on known land, which at the
  start of a defence is the whole county. On the field enemies show only on fog-0 cells, in sight now: each battle
  tick `FUN_00450510` turns every 0 back into 1 and our units clear their sight again (see
  [`EXE_FORMATS.md`](./EXE_FORMATS.md#shadow-of-war-fog)).
- **The council's minimaps** never show units. `FUN_00431fc2` is the council panel's set-up: it fills the rect table
  of the twelve 128x128 county minimaps (`0x750a38`) among the other panel rects. The Constructions tab draws an
  enemy county's minimap with its buildings (`FUN_004251a9` mode 3) under "Our spies report" from level 4
  (`FUN_004375fe`); below that it shows "Conquer this province first" at panel (0x55, 0x32) and the dark castle
  picture (0x172,0xa6a)-(0x22b,0xb6c) at panel (0x38, 0x50).

**Remake** (`spies.ts`, `state.ts`, `council.tsx`): the weekly rolls (2% at armament 5), levels and reports, the
caught spy lost when its message is clicked away, spies kept through an attack on our county (stationed there when it
falls), spies joining the garrison of a county we conquer, the map
report's known land, the Constructions minimap and the battle minimap's enemy dots on known land (`known-land.ts`)
follow the above, and an enemy county without the map shows "Conquer this province first" over the dark castle
picture as the original does, including the opening frame of a Sultan attack without those dots.

## Event messages (`FUN_00433de7`, `FUN_004333ae`, `FUN_0042713f`)

- **Queue** (O): `FUN_00433de7(id, a, b, c)` appends a message: the id byte at `0x751428[n]`, and three ints at
  `0x74f730` (a: a county), `0x74f668` (b: a number, a second county or a building kind) and `0x74f5a0` (c: a second
  number). `0x74f598` counts them, `0x751420` is the one on show. The ids are 0 "Prepare for battle", 1 "We're under
  attack", 2 to `0x21` event texts, `0x23` desertion, `0x24` spy caught, `0x25` to `0x28` the spies' reports and
  `0x29` building completed; `0x22` has no text. Only 0 to 4, 6 to 9, `0x17` to `0x1b`, `0x23` and `0x29`
  (`FUN_0043ebfb`) and `0x24` to `0x28` (`FUN_004493fc`) are ever queued.
- **The scroll** (O): `FUN_004333ae` plays the id's sound once (`FUN_00424dd0`), draws the Accounts scroll
  (0,0xcee)-(0x140,0xdde) at (0xa0, 0x78) and the sword-and-shield picture (0x1fb,0xc52)-(0x280,0xcfc) at
  (0xb0, 0xa5) on it, then the text with `FUN_0042713f`. The Next button (`FUN_00433d9b`) runs the message's effect
  (`FUN_00433747`: ids 0 and 1 start the battle in county a, `0x24` loses the spy) and shows the next one.
- **How a sentence is built** (O): there are no sentence templates and no `sprintf` for text. `FUN_0042713f` is one
  switch on the id, and each case draws its own lines with `FUN_0041b750(x, y, text)`, which draws one string and
  returns its width: the title at (0x13b, 0xaa) and one line every 15 pixels below it (0xb9, 0xc8, 0xd7, ...), all at
  x 0x13b, to the right of the picture. A county is a 12-way switch on a with its own copy of each name; a building
  is a 4-way switch on b; a number is `sprintf("%d")` (`FUN_0041b830`). Each value sits at an x fixed in the code just
  after the fragment before it, and the fragment after it is drawn at that x plus the value's width (`0x751fa4`), as a
  rule plus 4 pixels when it starts with a word and nothing when it starts with punctuation ("Braila" + ". Now,"). Lines never
  wrap: every break is in the code. That is why the executable holds the twelve names again for every place a county
  goes, and why the catalog's templates (`scripts/extract-strings/catalog-spec.ts`) give the same text.
- **Pending battles and the end** (O): a battle is announced by the same scroll (ids 0 and 1), no dialog with army
  sizes or a choice; its Next arrow starts the battle. The end of the game plays a film (End or Hang) and the EXE
  shows nothing after it that we know of. Remake: a battle shows the scroll from `battleMessage`; after the End or
  Hang film the remake returns to the main menu.
- **Game over and victory** (O): Hang plays after any failed attack on a Sultan county and at game over. Game over is
  checked only at the end of a battle (`FUN_00449017`): none of the 12 counties holds a unit of ours; owning counties
  is never checked. It frees every county's units, resets the fog, forces Hang and goes to the main menu, where New
  Game asks no confirmation and the "game in memory" items (Save) are greyed. End plays at the very start of the
  weekly turn (`FUN_0043ebfb`) once no county is the Sultan's, then the main menu; the game stays in memory. Taking the
  last county therefore plays Flag, returns to the council, and End plays on the next End Turn.
  Remake (`checkOutcome`, `endWeek`): the same; a game is lost only after a battle of ours, and won at the start of
  `endWeek`. A lost game gives New Game without a question and Save greyed; a won game is also treated as over.
- **Remake** (`council.tsx`): the scroll, the picture and each line sit at the same places as in the EXE, and the
  text is the same. The remake only joins a fragment that starts with punctuation to the line before it.

## Training and constructions when a county changes hands (`FUN_0043ebfb`, `FUN_00449017`, `FUN_00441d4b`)

The manual (pages 21-22) says we take over the troops the enemy is training, and the buildings he is building, in a
county we conquer. The EXE keeps both with the county, not with its owner, but the Sultan never starts any, so the
only jobs that change hands are ours.

- **The Sultan trains and builds nothing** (O). The training counters `0x74f3e8[county * 9 + type]` are only started
  by `FUN_00433192`, which pays from our treasury (`0x5e8760` gold, `0x5e8778` men) for the council's county
  `0x5e87bc`; its Train buttons (`FUN_00434c73`) do nothing in a county of the Sultan. The construction state (kind
  `0x48ea68`, style `0x751fe0`, site `0x752010`, counters `0x751390` repair, `0x751394` upgrade, `0x751398` new
  building, per county) is only written by the Constructions tab (`FUN_0042f249`, `FUN_00433843`, `FUN_00434043`,
  `FUN_0043579b`), also for `0x5e87bc` and paid by us. Neither the Sultan AI (`FUN_0043e7e7`) nor his garrisons
  (`FUN_0043e597`) touch them.
- **The jobs stay with the county** (O). The end of week (`FUN_0043ebfb`) advances every county's training and
  constructions whoever owns it. A finished batch is `FUN_00441d4b(-1, county, type)`, which adds it to the unit list
  of the county's owner of that moment: ours (`0x6f1044`) for owner 0, the Sultan's (`0x6f4ec8`) otherwise. A
  finished building is placed (`FUN_00448997`) and raises the county's income for whoever owns it, and a new castle
  queues "Building completed!" (`0x29`) for that county either way.
- **A battle that changes the owner leaves them alone** (O). `FUN_00449017` sets the owner and the fog, and nothing
  else writes a counter but the council, loading a save and a new game (`FUN_00416e10`). So when the Sultan takes a
  county of ours he gets the troops it was training and the building it was building once their weeks are up, and
  when we win it back before then, they are ours again. The gold, material and men we paid are not given back. The
  council cannot cancel the job of a county we have lost, since its Train and Constructions tabs only act on our own.

**Remake** (`applyBattle` and `endWeek` in `state.ts`): as the EXE. A battle that changes a county's owner leaves its
training and construction alone, and the end of week finishes them for the county's owner of that moment. The
"ready" and "is built" lines of the log are only written for our own counties, and cancelling a job in a county we
have lost does nothing.

## What the manual says that the EXE does not do

- **Targets on the survey map** (manual page 14: attacking an enemy province shows the target on the survey map,
  then the other targets lit in order of importance). Nothing in the English build marks a target (O). The battle's
  draw (`FUN_0044ede0`) calls the panel (`FUN_0044fb00`), the minimap (`FUN_0044fc40`: the terrain by fog and the
  view rectangle), the map (`FUN_0044fe00`), an empty function (`FUN_0044ff20`) and the fog (`FUN_00451de0`); the
  minimap's unit dots come from `FUN_00454f20` (see [Spies](#spies-fun_004493fc--spiests)). The council's minimaps
  draw no target either: the Constructions tab shows an enemy county's buildings plain (`FUN_004251a9` mode 3) and
  lights buildings only in modes 0 to 2 of our own counties (repair, upgrade and build). The EXE's own help calls
  the spies' level-4 report the "Survey Map", which only shows "the stationed enemy troops in the minimap in Battle
  mode" (help text, O). No string names a target or an objective. Whether `FUN_0044ff20` once held the manual's
  feature is not known.
- **Buildings help catch enemy spies** (manual page 27). The Sultan sends no spies (O): the only spy rolls are in
  the weekly pass `FUN_004493fc`, for our spies in his counties, and they read nothing but the spy count and the spy
  upgrade `0x7a1468` (5%, or 2% at armament 5), no building. In a county that is not his the pass only unfolds our
  own spies (`FUN_0044a050`). His garrisons hold no spies (types 0, 1, 3, 5, 6, 7, `FUN_00417180`), and the event
  text "We have captured a Turkish spy in ... to spy for us instead" (message `0x1c`, `FUN_0042713f`) is never
  queued (see [Event messages](#event-messages-fun_00433de7-fun_004333ae-fun_0042713f)). So a fortification or
  stronghold changes no catch chance. What his attacks do with the spy slot of their draw is a separate question.

The remake does the same as the EXE for both: no target on any minimap, no Sultan spies and a flat catch chance.

## Not covered here

The random events' odds and effects are in `campaign/events.ts`, with the addresses they come from.
