# Weekly campaign rules from DRACULA.EXE

What `endWeek` (`src/game/campaign/state.ts`) takes from the English EXE's end-of-week code `FUN_0043ebfb`, and
what is still our own design. **O** = observed in the code, **I** = inferred meaning. Addresses are the EXE's
virtual addresses; the Ghidra pseudocode is regenerated with REA, not committed.

Per county `c` the EXE keeps its owner at `0x6f0fe4 + c * 0x7d7c` (0 = player, 1 = Sultan, O): there are no other
owners, so no boyar counties and no fights that do not involve us.

## Order of the week (O)

Victory check, the **graph** point (below), market reset, research, construction, training, **income** (each county's gold, material, food and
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
  added.
- **Still our design:** the EXE's pool is "points per army record" decremented once per draw, so it can send more
  than the county holds (I); we send only what is there. Arrival is immediate (no march time). Source units are
  removed from the county when they set out.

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
  one without puts everything in the field. Each field group gets a random mode 0..5 and the points it cannot
  spend carry to the next group. Modes: 0 groups of five swordsmen, 1 crossbowmen, 2 five of either, 3 knights, 4 a
  mix (infantry, knights, juggernauts, artillery), 5 artillery plus an infantry half.
- **Still our design / not ported:** camp spots share points equally (the EXE weights 1/2/4/6 by camp class, which
  gamedata does not carry); the building share is split evenly, kind 0 posts use mode 2 and kind 1 mode 1 (O),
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
- Units heal 10% of their health a week (`hp += 0.1 * max`, O).

## Council graph (`FUN_0043ebfb`, `FUN_0041cd60`, `FUN_0041bed0`)

- The graph buffer `0x6f0a00` holds 5 series (stride `0x28` ints) of 20 points, each point an (x, y) pair (O).
  `FUN_00416e10` zeroes it for a new game, and the save files keep all 800 bytes (`FUN_00416230`, `FUN_00416880`).
- Each end of week, right after the victory check and before research, training and income, every series shifts
  one point left (1..19 to 0..18) and point 19 becomes the resource's value `0x5e8760[r * 2] / 10` (O). So the graph
  is a fixed window of 20 weeks, newest at the right, showing the resources as they stood when the week was ended.
- `FUN_0041cd60` draws each series that is switched on with `FUN_0041bed0`: negative points become 0, x steps
  `width / 20`, and y is scaled by `height / max` over the series' 20 points (`height` when the max is 0), so every
  series has its own scale with 0 at the bottom (O). The line is smoothed with a 20-entry kernel at `0x46fb18` before
  it is drawn (I); the remake draws straight lines.
- No message is queued: ending the week only updates the resource panel and the graph. The Accounts scroll shows
  the week's event and report messages only.
- Remake: `GameState.history` keeps the last 20 weeks (whole values, saved with the game); `graphSeries` in
  `council-view.ts` pads it with zeros and divides by 10 when drawing.

## Damage to buildings after a battle

In battle every wall, tower and gate tile has its own hit points (see
[`EXE_BATTLE_ENGINE.md`](./EXE_BATTLE_ENGINE.md#walls-towers-and-gates)); the campaign keeps one state per building
(design choice, `structures.ts`): ruined once half of its tiles are destroyed, else damaged if any tile is. The next battle
there starts with all its tiles in that state, so one breach leaves the gate open until Repair.

## Auto-resolve

None in the weekly path (O, searched `FUN_0043ebfb` and callees). `autoResolve` in `state.ts` only serves the
council's "auto" button and is a design choice.

## Saves and the autosave — `save.ts`

The EXE writes a save in one place only, the Save panel's confirm (`FUN_0041f570` → `FUN_00416880`, which writes
`Saves\<name>.<slot>` through `SaveGame.tmp`, O). There are 8 slots, 0 to 7, and `DAT_005eb32c` holds the next free
one (O). It never autosaves. Continue (`FUN_0041e610` case 0) only resumes the game still in memory (`DAT_0046ff54`).
The Save item's flag `DAT_005eb694` is set by New game, Load (`FUN_0041f1c0`) and Continue, and cleared when the game
ends (O); `canSaveGame` follows it.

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

## Not covered here

Spies (`FUN_004493fc`: 5% loss per spy, intel levels from `3 * spies + Σ(1 + rand(6))`) and the random events keep
their designed rates for now; the events are `campaign/events.ts`.
