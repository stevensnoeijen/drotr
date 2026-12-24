import { describe, expect, it } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import { setFlags } from '~/engine/grid/cell-grid';
import type { Point } from '~/engine/grid/pathfinding';
import { strikeSystem } from '~/engine/units/strike';
import {
  combatSystem,
  movementSystem,
  type UnitEvent,
} from '~/engine/units/systems';
import { buildingOf, countyWith } from '~/test/building-map';
import { testUnit } from '~/test/unit-fixtures';

import type { Building, Kind } from '../data/gamedata';
import { CELL_BLOCKED, CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { createGates, isShut } from './gates';
import { BATTLE_TICK_SECONDS } from './projectiles';
import { createSiege } from './siege';
import {
  castleLayout,
  chooseCastle,
  chooseMethod,
  CASTLE_TRIES,
  chooseSiege,
  createSiegeSystem,
  fewAway,
  huntGoal,
  isManned,
  muchCloser,
  surveyCastle,
  surveyTower,
  wallAim,
  WALL_AIM,
  type Attacker,
  type SiegeMethod,
  type SiegeSurvey,
} from './siege-ai';
import { createStructures } from './structures';
import { battleTerrain, doorwayOn, passableOn } from './terrain';
import { draculaUnitRules, STRIKE_RULES } from './unit-rules';

/** The fortification of Fagaras on county tile (20, 20), 11x11 tiles: its gate block hangs from tile (24, 28), cell (48, 56). */
const FORT = buildingOf(2, 0);
const CORNER = { x: 48, y: 56 };
/** Its centre, by the EXE's size table (12 tiles): cell (52, 52). */
const CENTRE = { x: 52, y: 52 };
const COURTYARD = { x: 51, y: 52 };
/** The reach entries the survey reads (0x492518, upgraded column): 5 for catapults and cannons, 1 for juggernauts. */
const REACH = [1, 5, 0, 1, 0, 1, 5, 5, 0];
const reach = (type: number) => REACH[type];

/** A rand() that gives these rolls of FUN_00421a40(100), then 50s. */
const rolls =
  (...r: number[]) =>
  () =>
    (r.shift() ?? 50) / 100;

const setup = (building: Building = FORT) => {
  const county = countyWith([building]);
  const { map } = county;
  const world = createWorld<BattleEntity>();
  const structures = createStructures({ ...county });
  const gates = createGates({
    map,
    world,
    found: county.gates,
    stateOf: (g) => structures.state(g.tiles[0].x, g.tiles[0].y) ?? 0,
    owner: 0,
  });
  const passable = passableOn(map);
  const doorway = doorwayOn(map);
  const rules = draculaUnitRules(battleTerrain(map));
  const siege = createSiege({
    world,
    rules,
    structures,
    gates,
    passable,
    doorway,
  });
  const add = (kind: Kind, side: 0 | 1, at: Point) => {
    const u = testUnit(
      side,
      at.x * CELL_PX + CELL_PX / 2,
      at.y * CELL_PX + CELL_PX / 2,
      { attack: 15, accuracy: 100, range: kind === 5 ? 0 : 12, speed: 5 }
    );
    u.unit!.type = kind;
    return world.add({ ...u, kind });
  };
  const survey = (
    attackers: Attacker[],
    inside = false,
    more: { method?: SiegeMethod; defenders?: Attacker[] } = {}
  ) =>
    surveyCastle({
      castle: building,
      castleIndex: 0,
      inside,
      method: more.method ?? 0,
      defenders: more.defenders ?? [],
      attackers,
      gates: gates.list,
      passable,
      doorway,
      reach,
    })!;
  const standing = (tx: number, ty: number) => {
    const s = structures.state(tx, ty);
    return s === 0 || s === 1;
  };
  return {
    ...county,
    map,
    world,
    rules,
    passable,
    doorway,
    structures,
    gates,
    siege,
    add,
    survey,
    standing,
  };
};

const unitAt = (cell: Point, type = 0): Attacker => ({ type, cell });

describe('the way in (FUN_004076e0)', () => {
  const around = (dx: number, dy: number) => [
    { x: CENTRE.x + dx, y: CENTRE.y + dy },
  ];

  it('goes for the side of the castle its units are on', () => {
    const r = () => 0.5;
    expect(chooseMethod(FORT, around(0, 20), r)).toBe(0); // below: the gate
    expect(chooseMethod(FORT, around(-20, 0), r)).toBe(1); // left
    expect(chooseMethod(FORT, around(20, 0), r)).toBe(2); // right
    expect(chooseMethod(FORT, around(0, -20), r)).toBe(3); // above: the back
  });

  it('measures from the mean of its units, rounded towards zero', () => {
    const r = () => 0.5;
    // Mean (52, 73.5) rounds to (52, 73): below.
    const units = [
      { x: 40, y: 80 },
      { x: 64, y: 67 },
    ];
    expect(chooseMethod(FORT, units, r)).toBe(0);
  });

  it('settles the diagonals and the centre as the EXE does', () => {
    const r = () => 0.5;
    expect(chooseMethod(FORT, around(-5, 5), r)).toBe(1);
    expect(chooseMethod(FORT, around(-5, -5), r)).toBe(1);
    expect(chooseMethod(FORT, around(5, 5), r)).toBe(0);
    expect(chooseMethod(FORT, around(5, -5), r)).toBe(2);
    expect(chooseMethod(FORT, around(0, 0), r)).toBe(3);
  });

  it('takes another way one time in ten, either of two', () => {
    // First roll below 10, then the second above 49 or not.
    const cases: [number, number, number[]][] = [
      [0, 20, [9, 49]],
      [0, 20, [9, 50]],
      [-20, 0, [9, 49]],
      [-20, 0, [9, 50]],
      [20, 0, [9, 49]],
      [20, 0, [9, 50]],
      [0, -20, [9, 49]],
      [0, -20, [9, 50]],
      [0, 20, [10]],
    ];
    const got = cases.map(([dx, dy, r]) =>
      chooseMethod(FORT, around(dx, dy), rolls(...r))
    );
    expect(got).toEqual([1, 2, 0, 3, 0, 3, 1, 2, 0]);
  });

  it('always goes for the gate of a stronghold of style 3 to 5', () => {
    for (const style of [3, 4, 5]) {
      const b = buildingOf(3, style);
      expect(chooseMethod(b, [{ x: 0, y: 0 }], () => 0.5)).toBe(0);
    }
    expect(chooseMethod(buildingOf(3, 0), [{ x: 0, y: 0 }], () => 0.5)).toBe(1);
  });

  it('picks any way with no units', () => {
    expect(chooseMethod(FORT, [], () => 0.6)).toBe(2);
  });
});

describe('the castle to besiege (FUN_00407920)', () => {
  const fort = buildingOf(2, 0, 20, 20);
  const stronghold = buildingOf(3, 0, 60, 20);
  const tower = buildingOf(1, 0, 40, 40);
  const inFort = { x: 50, y: 50 };
  const inStronghold = { x: 140, y: 60 };

  it('takes the nearest castle that still has a defender in it', () => {
    const list = [fort, stronghold];
    // The EXE measures from the building's corner in tiles to the mean in
    // cells, so units at cell (30, 30) are nearest the fort's corner (20, 20).
    expect(chooseCastle(list, [{ x: 30, y: 30 }], [inFort, inStronghold])).toBe(
      0
    );
    expect(chooseCastle(list, [{ x: 60, y: 30 }], [inFort, inStronghold])).toBe(
      1
    );
    expect(chooseCastle(list, [{ x: 30, y: 30 }], [inStronghold])).toBe(1);
    expect(chooseCastle(list, [{ x: 30, y: 30 }], [])).toBeUndefined();
  });

  it('takes lone towers and the other kinds too', () => {
    expect(
      chooseCastle(
        [fort, tower],
        [{ x: 80, y: 80 }],
        [inFort, { x: 81, y: 81 }]
      )
    ).toBe(1);
    const kind0 = buildingOf(0, 22, 40, 40);
    expect(chooseCastle([kind0], [{ x: 80, y: 80 }], [{ x: 81, y: 81 }])).toBe(
      0
    );
  });

  it('gives a kind-0 building 8 tiles of ground each way, whatever its style', () => {
    const kind0 = buildingOf(0, 22);
    expect(isManned(kind0, [{ x: 36, y: 36 }])).toBe(true);
    expect(isManned(kind0, [{ x: 55, y: 55 }])).toBe(true);
    expect(isManned(kind0, [{ x: 56, y: 40 }])).toBe(false);
    expect(isManned(kind0, [{ x: 40, y: 35 }])).toBe(false);
  });

  it('gives a lone tower the 6 by 7 tiles of the table, and one of style 1 none', () => {
    // The table has 6 by 7 for style 0 and nothing for the other styles.
    expect(isManned(tower, [{ x: 91, y: 93 }])).toBe(true);
    expect(isManned(tower, [{ x: 92, y: 80 }])).toBe(false);
    const style1 = buildingOf(1, 1, 40, 40);
    expect(isManned(style1, [{ x: 79, y: 79 }])).toBe(true);
    expect(isManned(style1, [{ x: 83, y: 83 }])).toBe(false);
  });

  it('counts a defender up to 4 cells before the castle and to the end of the size table', () => {
    // 12 tiles of the table for an 11-tile fortification: cells 36 to 63.
    expect(isManned(fort, [{ x: 36, y: 36 }])).toBe(true);
    expect(isManned(fort, [{ x: 35, y: 50 }])).toBe(false);
    expect(isManned(fort, [{ x: 63, y: 63 }])).toBe(true);
    expect(isManned(fort, [{ x: 64, y: 50 }])).toBe(false);
  });
});

describe('a lone tower (FUN_00408140)', () => {
  const tower = buildingOf(1, 0, 10, 10);
  const line = (n: number, at: Point) =>
    Array.from({ length: n }, (_, i) => ({ x: at.x + i, y: at.y }));

  it('gathers 5 cells below its corner', () => {
    const t = surveyTower(tower, []);
    expect(t.corner).toEqual({ x: 20, y: 20 });
    expect(t.spot).toEqual({ x: 20, y: 25 });
  });

  it('counts its units away, not a share of them: fewer than 10 over 60 cells is in position', () => {
    // 61 cells below the corner.
    expect(surveyTower(tower, line(9, { x: 20, y: 81 })).inPosition).toBe(true);
    expect(surveyTower(tower, line(10, { x: 20, y: 81 })).inPosition).toBe(
      false
    );
    expect(
      surveyTower(tower, [
        ...line(10, { x: 20, y: 80 }),
        ...line(40, { x: 20, y: 90 }),
      ]).inPosition
    ).toBe(false);
    expect(surveyTower(tower, line(9, { x: 20, y: 161 })).close).toBe(true);
    expect(surveyTower(tower, line(10, { x: 20, y: 161 })).close).toBe(false);
    expect(surveyTower(tower, line(10, { x: 20, y: 160 })).close).toBe(true);
  });
});

describe('the hunt (FUN_00407aa0)', () => {
  const pair = [
    { x: 10, y: 10 },
    { x: 12, y: 10 },
  ];

  it('goes a quarter, a third or half of the way to our nearest unit, by its distance', () => {
    // From the mean (11, 10): 219 cells, 139, 89.
    expect(huntGoal(pair, [{ x: 230, y: 10 }], 20)?.goal).toEqual({
      x: 65,
      y: 10,
    });
    expect(huntGoal(pair, [{ x: 150, y: 10 }], 20)?.goal).toEqual({
      x: 57,
      y: 10,
    });
    expect(huntGoal(pair, [{ x: 100, y: 10 }], 20)?.goal).toEqual({
      x: 55,
      y: 10,
    });
  });

  it('goes to its cell within 50 cells', () => {
    const h = huntGoal(pair, [{ x: 61, y: 40 }], 20)!;
    expect(h.distance).toBe(50);
    expect(h.goal).toEqual({ x: 61, y: 40 });
  });

  it('takes our nearest unit, the first of two as near', () => {
    const ours = [
      { x: 100, y: 10 },
      { x: 30, y: 30 },
      { x: 0, y: 30 },
    ];
    expect(huntGoal(pair, ours, 20)?.target).toBe(1);
    expect(huntGoal(pair, ours.slice(2).concat(ours[1]), 20)?.target).toBe(0);
  });

  it('measures from the unrounded mean and rounds towards zero', () => {
    // Mean (10.67, 10.33); ours 99 and 49 cells off: half of the way.
    const three = [
      { x: 10, y: 10 },
      { x: 11, y: 10 },
      { x: 11, y: 11 },
    ];
    const h = huntGoal(three, [{ x: 110, y: 60 }], 15)!;
    expect(h.distance).toBe(99);
    expect(h.goal).toEqual({ x: 60, y: 35 });
    // 15 steps along (99.33, 49.67) / (99 + 49).
    expect(h.fallback).toEqual({ x: 20, y: 15 });
  });

  it('has nothing to go for without our units', () => {
    expect(huntGoal(pair, [], 20)).toBeUndefined();
  });
});

describe('castle layouts (FUN_00408640)', () => {
  it('follow the kind and style, and the outer walls of the big strongholds', () => {
    const layouts = [0, 1, 2, 3, 4, 5].map((s) => [
      castleLayout({ kind: 2, style: s }),
      castleLayout({ kind: 3, style: s }),
      castleLayout({ kind: 3, style: s }, true),
    ]);
    expect(layouts).toEqual([
      [0, 3, 3],
      [1, 4, 4],
      [2, 5, 2],
      [undefined, 3, 3],
      [undefined, 4, 4],
      [undefined, 5, 2],
    ]);
    expect(castleLayout({ kind: 1, style: 0 })).toBeUndefined();
  });

  it('aim at the walls of each fortification and stronghold', () => {
    // Each aim lies on a standing wall tile of its castle, on the side it is for.
    for (const [kind, style, layout] of [
      [2, 0, 0],
      [2, 1, 1],
      [2, 2, 2],
      [3, 0, 3],
      [3, 1, 4],
      [3, 2, 5],
      [3, 3, 3],
      [3, 4, 4],
      [3, 5, 5],
    ] as const) {
      const b = buildingOf(kind, style);
      const { survey, structures } = setup(b);
      const s = survey([]);
      expect(s.layout).toBe(layout);
      for (const m of [1, 2, 3] as const) {
        const p = {
          x: s.corner.x + WALL_AIM[m][layout][0],
          y: s.corner.y + WALL_AIM[m][layout][1],
        };
        expect(structures.state(p.x >> 1, p.y >> 1)).toBe(0);
      }
    }
  });
});

describe('the survey (FUN_00408640)', () => {
  it('finds the gate block and counts the living units per type', () => {
    const { survey, gates } = setup();
    const s = survey([
      unitAt({ x: 10, y: 10 }, 0),
      unitAt({ x: 11, y: 10 }, 0),
      unitAt({ x: 12, y: 10 }, 5),
      unitAt({ x: 13, y: 10 }, 7),
    ]);
    expect(s.corner).toEqual(CORNER);
    expect(s.gate).toBe(gates.list[0]);
    expect(s.counts).toEqual([2, 0, 0, 0, 0, 1, 0, 1, 0]);
    expect(s.gateShut).toBe(true);
    expect(s.opening).toBe(false);
    expect(s.inside).toBe(false);
  });

  it('sees an opening once the gate opens or a wall is breached', () => {
    const open = setup();
    open.gates.set(0, true);
    expect(open.survey([]).gateShut).toBe(false);
    expect(open.survey([]).opening).toBe(true);
    const breached = setup();
    // The west wall, two tiles thick at row 25.
    breached.structures.hit(20, 25, 255);
    breached.structures.hit(21, 25, 255);
    expect(breached.survey([]).opening).toBe(true);
    expect(breached.survey([]).gateShut).toBe(true);
  });

  it('has artillery in range of the gate within 5 cells of its doors', () => {
    const { survey } = setup();
    // The doors start at (50, 58).
    for (const type of [6, 7]) {
      expect(survey([unitAt({ x: 55, y: 63 }, type)]).artilleryAtGate).toBe(
        true
      );
      expect(survey([unitAt({ x: 51, y: 64 }, type)]).artilleryAtGate).toBe(
        false
      );
    }
    expect(survey([unitAt({ x: 51, y: 60 }, 0)]).artilleryAtGate).toBe(false);
  });

  it('has a juggernaut at the gate within 1 cell of its doors', () => {
    const { survey } = setup();
    expect(survey([unitAt({ x: 50, y: 59 }, 5)]).ramAtGate).toBe(true);
    expect(survey([unitAt({ x: 51, y: 59 }, 5)]).ramAtGate).toBe(true);
    expect(survey([unitAt({ x: 50, y: 60 }, 5)]).ramAtGate).toBe(false);
  });

  it('has artillery in range of a wall within its reach and 3 more', () => {
    const { survey } = setup();
    // The left wall's aim: (40, 48); the right's (60, 48); the back's (51, 41).
    const s = survey([unitAt({ x: 32, y: 48 }, 7)]);
    expect(s.artilleryAtWall).toEqual({ 1: true, 2: false, 3: false });
    expect(survey([unitAt({ x: 31, y: 48 }, 7)]).artilleryAtWall[1]).toBe(
      false
    );
    expect(survey([unitAt({ x: 68, y: 40 }, 6)]).artilleryAtWall[2]).toBe(true);
    expect(survey([unitAt({ x: 51, y: 33 }, 6)]).artilleryAtWall[3]).toBe(true);
  });

  it('goes for the inner gate of a big stronghold once inside its outer walls', () => {
    const big = buildingOf(3, 2, 20, 10);
    const { survey, gates, structures } = setup(big);
    // The outer gate hangs from tile (39, 47), the inner from (39, 34).
    const outer = { x: 78, y: 94 };
    const inner = { x: 78, y: 68 };
    const outerGate = gates.list.find((g) =>
      g.cells.some((c) => c.y === outer.y + 2)
    )!;
    const s = survey([]);
    expect(s.layout).toBe(5);
    expect(s.corner).toEqual(outer);
    expect(s.gate).toBe(outerGate);
    expect(s.inside).toBe(false);
    // Broken open: a way leads in, and the gate is no longer intact.
    structures.hit(40, 48, 255);
    const broken = survey([]);
    expect(broken.opening).toBe(true);
    expect(broken.inside).toBe(true);
    // This survey still measured at the outer gate; the next one goes in.
    expect(broken.corner).toEqual(outer);
    const next = survey([], true);
    expect(next.layout).toBe(2);
    expect(next.corner).toEqual(inner);
    expect(next.gate).not.toBe(outerGate);
    expect(next.gateShut).toBe(true);
  });

  it('is in position once fewer than 30% of its units are over 60 cells from the approach point', () => {
    const { survey } = setup();
    // Layout 0, method 0: the approach point is corner + (5, 30), (53, 86).
    const point = { x: 53, y: 86 };
    const units = (far: number, cellsAway: number) =>
      Array.from({ length: 10 }, (_, i) =>
        unitAt({ x: point.x, y: point.y - (i < far ? cellsAway : 0) })
      );
    expect(survey(units(3, 61)).inPosition).toBe(false);
    expect(survey(units(2, 61)).inPosition).toBe(true);
    expect(survey(units(3, 60)).inPosition).toBe(true);
  });

  it('takes the approach point of the way in and the layout', () => {
    const { survey } = setup();
    // Method 1 in layout 0: corner + (-30, -5), (18, 51); 61 cells right of it is too far.
    expect(
      survey([unitAt({ x: 18, y: 51 })], false, { method: 1 }).inPosition
    ).toBe(true);
    expect(
      survey([unitAt({ x: 79, y: 51 })], false, { method: 1 }).inPosition
    ).toBe(false);
    // Layout 1's gate point lies left of the castle, as in the EXE:
    // corner (50, 64) + (-30, -5).
    const l1 = setup(buildingOf(2, 1));
    const s = l1.survey([unitAt({ x: 20, y: 59 })]);
    expect(s.layout).toBe(1);
    expect(s.corner).toEqual({ x: 50, y: 64 });
    expect(s.inPosition).toBe(true);
  });

  it('is close once fewer than 30% of its units are over 140 cells from the castle origin', () => {
    const { survey } = setup(buildingOf(2, 0, 80, 80));
    // The castle origin is cell (160, 160).
    const units = (far: number, cellsAway: number) =>
      Array.from({ length: 10 }, (_, i) =>
        unitAt({ x: 160 - (i < far ? cellsAway : 0), y: 160 })
      );
    expect(survey(units(3, 141)).close).toBe(false);
    expect(survey(units(2, 141)).close).toBe(true);
    expect(survey(units(3, 140)).close).toBe(true);
  });

  it('sees our units before the gate, in one rectangle for every layout', () => {
    const { survey } = setup();
    const at = (dx: number, dy: number, type = 0) =>
      survey([], false, {
        defenders: [unitAt({ x: CORNER.x + dx, y: CORNER.y + dy }, type)],
      });
    expect(at(-6, 3).frontOccupied).toBe(true);
    expect(at(12, 9).frontOccupied).toBe(true);
    expect(at(13, 3).frontOccupied).toBe(false);
    expect(at(-7, 3).frontOccupied).toBe(false);
    expect(at(0, 2).frontOccupied).toBe(false);
    expect(at(0, 10).frontOccupied).toBe(false);
  });

  it('counts our crossbowmen in the two parts of the castle it looks at', () => {
    const { survey } = setup();
    const of = (dx: number, dy: number, type = 1) =>
      survey([], false, {
        defenders: [unitAt({ x: CORNER.x + dx, y: CORNER.y + dy }, type)],
      }).ourArchers;
    expect(of(-3, 0)).toEqual([1, 1]);
    expect(of(-2, 1)).toEqual([1, 1]);
    expect(of(-1, 0)).toEqual([0, 1]);
    expect(of(8, 1)).toEqual([0, 1]);
    expect(of(9, 0)).toEqual([0, 0]);
    expect(of(-7, 0)).toEqual([0, 1]);
    expect(of(0, 2)).toEqual([0, 0]);
    expect(of(0, -1)).toEqual([0, 0]);
    // Only crossbowmen count.
    expect(of(-3, 0, 0)).toEqual([0, 0]);
  });

  it('has nothing to say about a fortification the EXE has no gate site for', () => {
    const b = buildingOf(2, 3);
    expect(setup(b).survey([])).toBeUndefined();
  });
});

describe('the 30% rule (FUN_00408640)', () => {
  const point = { x: 100, y: 100 };
  const units = (far: number) =>
    Array.from({ length: 10 }, (_, i) => ({
      x: 100 + (i < far ? 61 : 60),
      y: 100,
    }));

  it('holds while fewer than 30% of the units are further than the range', () => {
    expect(fewAway(units(3), point, 60)).toBe(false);
    expect(fewAway(units(2), point, 60)).toBe(true);
    expect(fewAway(units(10), point, 61)).toBe(true);
  });

  it('never holds with no units', () => {
    expect(fewAway([], point, 60)).toBe(false);
  });
});

describe('the choice (FUN_0040e1e0)', () => {
  const base = (over: Partial<SiegeSurvey> = {}): SiegeSurvey => ({
    layout: 0,
    corner: CORNER,
    counts: [5, 5, 0, 5, 0, 1, 1, 1, 0],
    opening: false,
    inside: false,
    gateShut: true,
    artilleryAtGate: false,
    ramAtGate: false,
    artilleryAtWall: { 1: false, 2: false, 3: false },
    inPosition: true,
    close: true,
    frontOccupied: false,
    ourArchers: [0, 0],
    ...over,
  });
  const allStand = () => true;

  it('moves its units to the approach point when close but not in position', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const gate = chooseSiege(0, base({ inPosition: false }), FORT, allStand);
    expect(gate).toEqual({
      says: ['Method 0:', 'Move closer'],
      orders: [{ types: all, move: { x: 53, y: 86 }, closer: true }],
    });
    const left = chooseSiege(1, base({ inPosition: false }), FORT, allStand);
    expect(left).toEqual({
      says: ['Method 1:', 'Move closer..'],
      orders: [{ types: all, move: { x: 18, y: 51 }, closer: true }],
    });
    // Layout 1 copies the EXE's table as it is: the gate's point lies left.
    const l1 = chooseSiege(
      0,
      base({ inPosition: false, layout: 1 }),
      FORT,
      allStand
    );
    expect(l1.orders).toEqual([
      { types: all, move: { x: 18, y: 51 }, closer: true },
    ]);
  });

  it('moves its units most of the way to the gate when far from the castle', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    const far = base({ inPosition: false, close: false });
    expect(chooseSiege(0, far, FORT, allStand)).toEqual({
      says: ['Method 0:', 'Move much closer'],
      orders: [{ types: all, toward: CORNER, factor: -0.4, closer: true }],
    });
    expect(chooseSiege(3, far, FORT, allStand).says).toEqual([
      'Method 3:',
      'Move much closer..',
    ]);
  });

  it('sends a unit 60% of the way to the gate corner, rounded towards zero', () => {
    const at = (dx: number, dy: number) =>
      muchCloser({ x: CORNER.x + dx, y: CORNER.y + dy }, CORNER, -0.4);
    expect(at(50, 20)).toEqual({ x: CORNER.x + 20, y: CORNER.y + 8 });
    expect(at(-7, 3)).toEqual({ x: CORNER.x - 2, y: CORNER.y + 1 });
  });

  it('smashes a shut gate with its juggernauts while the others wait', () => {
    const c = chooseSiege(0, base(), FORT, allStand);
    expect(c.says).toEqual([
      'Method 0:',
      "We're in position",
      'The gate is closed',
      'Smash the gate',
    ]);
    const wait = { x: 51, y: 76 };
    expect(c.orders).toEqual([
      { types: [5], move: { x: 50, y: 59 } },
      { types: [0, 3], move: wait },
      { types: [1], move: wait },
      { types: [7], move: wait },
    ]);
    const at = chooseSiege(0, base({ ramAtGate: true }), FORT, allStand);
    expect(at.orders[0]).toEqual({ types: [5], strike: { x: 50, y: 58 } });
  });

  it('shoots the gate once no juggernaut is left', () => {
    const counts = [5, 5, 0, 5, 0, 0, 1, 0, 0];
    const c = chooseSiege(0, base({ counts }), FORT, allStand);
    expect(c.says.at(-1)).toBe('Shoot the gate');
    expect(c.orders[0]).toEqual({ types: [6, 7], move: { x: 51, y: 63 } });
    const at = chooseSiege(
      0,
      base({ counts, artilleryAtGate: true }),
      FORT,
      allStand
    );
    expect(at.orders[0]).toEqual({ types: [6, 7], strike: { x: 50, y: 58 } });
    expect(at.orders.slice(1).map((o) => o.types)).toEqual([[0, 3], [1]]);
  });

  it('goes KAMIKAZE with no siege equipment, and storms an open gate', () => {
    const none = chooseSiege(
      0,
      base({ counts: [5, 5, 0, 5, 0, 0, 0, 0, 0] }),
      FORT,
      allStand
    );
    expect(none.says.at(-1)).toBe('KAMIKAZE!!');
    // Every unit, juggernauts too, to corner + (3, 3).
    const all = [0, 1, 2, 3, 4, 5, 6, 7, 8];
    expect(none.orders).toEqual([{ types: all, move: { x: 51, y: 59 } }]);
    const open = chooseSiege(0, base({ gateShut: false }), FORT, allStand);
    expect(open.says).toEqual(['Method 0:', "We're in position", 'Storm in!!']);
    // Corner + (3, -3); the artillery 4 left and 2 above that.
    expect(open.orders).toEqual([
      { types: [0, 1, 3], move: { x: 51, y: 53 }, steady: true },
      { types: [6, 7], move: { x: 47, y: 51 }, steady: true },
    ]);
  });

  it('sends everyone to the front of the gate at our units before it, without swordsmen or knights', () => {
    const c = chooseSiege(
      0,
      base({ frontOccupied: true, counts: [0, 5, 0, 0, 0, 1, 1, 1, 0] }),
      FORT,
      allStand
    );
    expect(c).toEqual({
      says: ['Method 0:', "We're in position", 'All to the front'],
      orders: [{ types: [0, 1, 2, 3, 4, 5, 6, 7, 8], move: { x: 51, y: 62 } }],
    });
  });

  it('takes out our units before the gate with swordsmen and knights while the others wait', () => {
    const c = chooseSiege(0, base({ frontOccupied: true }), FORT, allStand);
    expect(c).toEqual({
      says: ['Method 0:', "We're in position", 'Take out those infront'],
      orders: [
        { types: [0, 3], move: { x: 51, y: 62 } },
        { types: [1, 2, 4, 5, 6, 7, 8], move: { x: 51, y: 76 } },
      ],
    });
  });

  it('shoots our crossbowmen in the castle with its own, taking turns from the right', () => {
    const wait = { x: 51, y: 76 };
    const right = { x: 58, y: 65 };
    const left = { x: 43, y: 65 };
    const both = chooseSiege(0, base({ ourArchers: [1, 2] }), FORT, allStand);
    expect(both).toEqual({
      says: ['Method 0:', "We're in position", 'Shoot the archers'],
      orders: [
        { types: [1], moveEach: [right, left], steady: true },
        { types: [0, 3], move: wait },
        { types: [7], move: wait },
      ],
    });
    const first = chooseSiege(0, base({ ourArchers: [1, 0] }), FORT, allStand);
    expect(first.orders[0]).toMatchObject({ moveEach: [left] });
    const second = chooseSiege(0, base({ ourArchers: [0, 1] }), FORT, allStand);
    expect(second.orders[0]).toMatchObject({ moveEach: [right] });
    // Layouts 3 to 5 shoot from one cell further out.
    const l3 = chooseSiege(
      0,
      base({ layout: 3, ourArchers: [1, 1] }),
      FORT,
      allStand
    );
    expect(l3.orders[0]).toMatchObject({
      moveEach: [
        { x: 59, y: 65 },
        { x: 42, y: 66 },
      ],
    });
    // Without crossbowmen of its own it goes on to the gate.
    const none = chooseSiege(
      0,
      base({ ourArchers: [1, 1], counts: [5, 0, 0, 5, 0, 1, 0, 0, 0] }),
      FORT,
      allStand
    );
    expect(none.says.at(-1)).toBe('Smash the gate');
  });

  it('deals with our units before the gate before our crossbowmen, and both before storming in', () => {
    const says = (over: Partial<SiegeSurvey>) =>
      chooseSiege(0, base({ gateShut: false, ...over }), FORT, allStand).says;
    expect(says({ frontOccupied: true, ourArchers: [1, 1] }).at(-1)).toBe(
      'Take out those infront'
    );
    expect(says({ ourArchers: [1, 1] }).at(-1)).toBe('Shoot the archers');
    expect(says({}).at(-1)).toBe('Storm in!!');
  });

  it('also shoots our crossbowmen through an opening on the side walls, not the back', () => {
    const storm = [
      { types: [0, 1, 3], move: { x: 51, y: 53 }, steady: true },
      { types: [6, 7], move: { x: 47, y: 51 }, steady: true },
    ];
    const open = base({ opening: true, ourArchers: [0, 1] });
    for (const m of [1, 2] as const) {
      expect(chooseSiege(m, open, FORT, allStand)).toEqual({
        says: [`Method ${m}:`, "We're in position", "There's a opening"],
        orders: [
          ...storm,
          { types: [1], moveEach: [{ x: 58, y: 65 }], steady: true },
        ],
      });
    }
    expect(chooseSiege(3, open, FORT, allStand).orders).toEqual(storm);
  });

  it('goes KAMIKAZE to the x of the front of the gate on both axes', () => {
    const none = (layout: SiegeSurvey['layout']) =>
      chooseSiege(
        0,
        base({ layout, counts: [5, 0, 0, 0, 0, 0, 0, 0, 0] }),
        FORT,
        allStand
      ).orders[0];
    expect(none(0)).toMatchObject({ move: { x: 51, y: 59 } });
    // Layout 4's front is (2, 5): (2, 2).
    expect(none(4)).toMatchObject({ move: { x: 50, y: 58 } });
  });

  it('shoots a side or back wall, and sends the others round to it', () => {
    const left = chooseSiege(1, base(), FORT, allStand);
    expect(left.says).toEqual([
      'Method 1:',
      "We're in position",
      'No opening in sight',
      'Shoot the wall',
      'Wall not in range',
      'Move archers to tower',
      'Smash the gate',
      'S & K Backup to left',
    ]);
    expect(left.orders).toEqual([
      { types: [6, 7], move: { x: 36, y: 48 } },
      { types: [1], move: { x: 38, y: 53 } },
      { types: [5], move: { x: 50, y: 59 } },
      { types: [0, 3], move: { x: 28, y: 51 } },
    ]);
    const right = chooseSiege(
      2,
      base({ artilleryAtWall: { 1: false, 2: true, 3: false } }),
      FORT,
      allStand
    );
    expect(right.orders).toEqual([
      { types: [6, 7], strike: { x: 60, y: 48 } },
      { types: [1], move: { x: 64, y: 56 } },
      { types: [5], move: { x: 50, y: 59 } },
      { types: [0, 3], move: { x: 73, y: 51 } },
    ]);
    const back = chooseSiege(3, base(), FORT, allStand);
    expect(back.says).toContain('Archers, Move close');
    expect(back.says.at(-1)).toBe('S & K Backup to back');
    expect(
      back.orders.map((o) => ('move' in o ? o.move : 'strike' in o && o.strike))
    ).toEqual([
      { x: 51, y: 36 },
      { x: 46, y: 38 },
      { x: 50, y: 59 },
      { x: 48, y: 31 },
    ]);
  });

  it('storms through an opening, and goes KAMIKAZE with no siege equipment, on a wall too', () => {
    expect(chooseSiege(2, base({ opening: true }), FORT, allStand)).toEqual({
      says: ['Method 2:', "We're in position", "There's a opening"],
      orders: [
        { types: [0, 1, 3], move: { x: 51, y: 53 }, steady: true },
        { types: [6, 7], move: { x: 47, y: 51 }, steady: true },
      ],
    });
    const none = chooseSiege(
      3,
      base({ counts: [5, 5, 0, 5, 0, 0, 0, 0, 0] }),
      FORT,
      allStand
    );
    expect(none.says.at(-1)).toBe('KAMIKAZE!');
    // The crossbowmen were sent before it gave up.
    expect(none.orders).toEqual([
      { types: [1], move: { x: 46, y: 38 } },
      { types: [0, 1, 2, 3, 4, 5, 6, 7, 8], move: { x: 51, y: 59 } },
    ]);
  });
});

describe('the wall aimed at (FUN_0040d5e0, FUN_0040d850, FUN_0040dac0)', () => {
  const s = { layout: 3 as const, corner: { x: 100, y: 100 } };
  // The left aim of layout 3 is (83, 83), on tile (41, 41).
  const left = { x: 83, y: 83 };
  const standingExcept =
    (...down: [number, number][]) =>
    (tx: number, ty: number) =>
      !down.some(([x, y]) => x === tx && y === ty);

  it('takes the inner tile of a stronghold side wall first, then the outer, then beyond', () => {
    const stronghold = { kind: 3 };
    expect(wallAim(1, s, stronghold, standingExcept())).toEqual({
      x: left.x + 2,
      y: left.y,
    });
    expect(wallAim(1, s, stronghold, standingExcept([42, 41]))).toEqual(left);
    expect(
      wallAim(1, s, stronghold, standingExcept([42, 41], [41, 41]))
    ).toEqual({ x: left.x + 4, y: left.y });
    // The right wall, (122, 84) on tile (61, 42), steps one cell and three.
    expect(wallAim(2, s, stronghold, standingExcept())).toEqual({
      x: 121,
      y: 84,
    });
    expect(wallAim(2, s, stronghold, standingExcept([60, 42]))).toEqual({
      x: 122,
      y: 84,
    });
    expect(
      wallAim(2, s, stronghold, standingExcept([60, 42], [61, 42]))
    ).toEqual({ x: 119, y: 84 });
  });

  it('keeps to the side walls of a fortification, and steps along the back wall of any castle', () => {
    const fort = { kind: 2 };
    expect(wallAim(1, s, fort, standingExcept())).toEqual(left);
    // The back aim of layout 3, (103, 66), on tile (51, 33).
    expect(wallAim(3, s, fort, standingExcept())).toEqual({ x: 103, y: 68 });
    expect(wallAim(3, s, fort, standingExcept([51, 34]))).toEqual({
      x: 103,
      y: 66,
    });
    expect(wallAim(3, s, fort, standingExcept([51, 34], [51, 33]))).toEqual({
      x: 103,
      y: 70,
    });
  });
});

describe('the siege AI at our castle (FUN_0044af60)', () => {
  const system = (
    env: ReturnType<typeof setup>,
    rand = () => 0.5,
    buildings = [FORT],
    opening = false
  ) => {
    const says: string[] = [];
    const run = createSiegeSystem({
      gates: env.gates,
      siege: env.siege,
      structures: env.structures,
      buildings,
      map: env.map,
      rules: env.rules,
      passable: env.passable,
      doorway: env.doorway,
      reach,
      rand,
      opening,
      log: (l) => says.push(l),
    });
    return { run, says };
  };
  const tick = BATTLE_TICK_SECONDS;

  it('turns every attacker berserk at once, and chooses on its first tick and every 49 after', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const sword = env.add(0, 1, { x: 51, y: 90 });
    const ours = env.add(0, 0, { x: 51, y: 50 });
    const { run, says } = system(env);
    const chose: number[] = [];
    for (let t = 1; t <= 150; t++) {
      const before = says.length;
      run(env.world, tick);
      if (says.length > before) chose.push(t);
    }
    expect(sword.mind).toBe('berserk');
    expect(ours.mind).toBeUndefined();
    expect(chose).toEqual([1, 50, 99, 148]);
  });

  describe('in a battle just begun (FUN_0040e820)', () => {
    const cellsTo = (u: BattleEntity, x: number, y: number) =>
      Math.max(
        Math.abs(Math.floor(u.position!.x / CELL_PX) - x),
        Math.abs(Math.floor(u.position!.y / CELL_PX) - y)
      );

    it('puts the attackers down near the castle and orders them from there', () => {
      const env = setup();
      const ours = env.add(0, 0, COURTYARD);
      const swords = [0, 1, 2, 3].map((i) =>
        env.add(0, 1, { x: 38 + i, y: 250 })
      );
      // Targeting has already run when the AI first does.
      swords[1].target = ours;
      const { run, says } = system(env, undefined, [FORT], true);
      // Its first call is its first tick, however short.
      run(env.world, tick / 3);
      for (const u of swords) {
        // 19 cells below the castle's bottom left corner, (40, 64).
        expect(cellsTo(u, 38, 83)).toBeLessThan(2);
        expect(u.target).toBeUndefined();
        expect(u.mind).toBe('berserk');
      }
      // From the border it would only move closer.
      expect(says).toEqual([
        'Method 0:',
        "We're in position",
        'The gate is closed',
        'KAMIKAZE!!',
      ]);
      expect(cellsTo(ours, COURTYARD.x, COURTYARD.y)).toBe(0);
      // Only once.
      swords[0].position = { x: 100 * CELL_PX, y: 250 * CELL_PX };
      for (let t = 0; t < 60; t++) run(env.world, tick);
      expect(cellsTo(swords[0], 100, 250)).toBe(0);
    });

    it('takes the way in from where the attackers end up', () => {
      const env = setup();
      env.add(0, 0, COURTYARD);
      // Below the castle, but a wall makes the way round it come in from the right.
      for (let x = 0; x < 200; x++)
        setFlags(env.map, x, 100, CELL_BLOCKED, true);
      const sword = env.add(0, 1, { x: 60, y: 150 });
      const { run, says } = system(env, undefined, [FORT], true);
      run(env.world, tick);
      // Under 20 cells from its top right corner.
      expect(cellsTo(sword, 64, 40)).toBeLessThan(21);
      expect(says[0]).toBe('Method 2:');
    });

    it('leaves the attackers of a saved battle where they are', () => {
      const env = setup();
      env.add(0, 0, COURTYARD);
      const sword = env.add(0, 1, { x: 38, y: 250 });
      const { run } = system(env);
      run(env.world, tick);
      expect(cellsTo(sword, 38, 250)).toBe(0);
    });

    it("goes to our nearest unit's x on both axes when no castle is manned, and hunts 49 ticks later", () => {
      const env = setup();
      env.add(1, 0, { x: 150, y: 80 });
      const sword = env.add(0, 1, { x: 200, y: 250 });
      const { run, says } = system(env, undefined, [FORT], true);
      run(env.world, tick);
      expect(cellsTo(sword, 150, 150)).toBeLessThan(2);
      expect(sword.path).toBeUndefined();
      for (let t = 0; t < 49; t++) run(env.world, tick);
      expect(sword.path).toBeDefined();
      expect(says).toEqual([]);
    });

    it('spends one more try on its castle', () => {
      const env = setup();
      env.add(1, 0, { x: 125, y: 125 });
      const sword = env.add(0, 1, { x: 120, y: 150 });
      const kind0 = buildingOf(0, 22, 60, 60);
      const { run } = system(env, undefined, [FORT, kind0], true);
      // Tries 1 and 2 on the first tick, the 101st at the 100th choice: it
      // gives up there and hunts from the one after.
      for (let t = 0; t < 49 * (CASTLE_TRIES - 1) + 1; t++)
        run(env.world, tick);
      expect(sword.path).toBeUndefined();
      for (let t = 0; t < 49; t++) run(env.world, tick);
      expect(sword.path).toBeDefined();
    }, 30_000);
  });

  it('sends juggernauts to the doors and the others to wait, from the gate side', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const ram = env.add(5, 1, { x: 50, y: 80 });
    const cannon = env.add(7, 1, { x: 40, y: 82 });
    const catapult = env.add(6, 1, { x: 60, y: 82 });
    const sword = env.add(0, 1, { x: 52, y: 84 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says).toEqual([
      'Method 0:',
      "We're in position",
      'The gate is closed',
      'Smash the gate',
    ]);
    expect(ram.path!.at(-1)).toEqual({ x: 50, y: 59 });
    // The cannon waits with the others; the catapult is left alone.
    for (const u of [cannon, sword]) {
      const end = u.path!.at(-1)!;
      expect(Math.max(Math.abs(end.x - 51), Math.abs(end.y - 76))).toBeLessThan(
        3
      );
    }
    expect(catapult.path).toBeUndefined();
    // Once at the doors it rams them.
    ram.position = { x: 50 * CELL_PX + 10, y: 59 * CELL_PX + 10 };
    ram.path = undefined;
    for (let t = 0; t < 49; t++) run(env.world, tick);
    expect(ram.strike?.cell).toEqual({ x: 50, y: 58 });
  });

  it('shoots the wall on the side its units are on', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const cannon = env.add(7, 1, { x: 34, y: 48 });
    const sword = env.add(0, 1, { x: 20, y: 52 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says.slice(0, 1)).toEqual(['Method 1:']);
    expect(says).toContain('Wall in range');
    expect(cannon.strike?.cell).toEqual({ x: 40, y: 48 });
    expect(sword.path!.at(-1)).toBeDefined();
    const end = sword.path!.at(-1)!;
    expect(Math.max(Math.abs(end.x - 28), Math.abs(end.y - 51))).toBeLessThan(
      3
    );
  });

  it('sends fighting and fleeing units to their place too, walking without looking for enemies', () => {
    const env = setup();
    const defender = env.add(0, 0, COURTYARD);
    const fighting = env.add(0, 1, { x: 52, y: 90 });
    fighting.target = defender;
    const fleeing = env.add(1, 1, { x: 54, y: 90 });
    fleeing.flee = { x: 0, y: 0 };
    const ram = env.add(5, 1, { x: 50, y: 80 });
    const { run } = system(env);
    run(env.world, tick);
    // Both wait 20 cells below the gate, at (51, 76).
    for (const u of [fighting, fleeing]) {
      expect(u.target).toBeUndefined();
      expect(u.flee).toBeUndefined();
      expect(u.forcedMove).toBe(true);
      const end = u.path!.at(-1)!;
      expect(Math.max(Math.abs(end.x - 51), Math.abs(end.y - 76))).toBeLessThan(
        3
      );
    }
    expect(ram.forcedMove).toBe(true);
  });

  it('does not send units again that are at their place or on their way', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const waiting = env.add(0, 1, { x: 51, y: 77 });
    const ram = env.add(5, 1, { x: 50, y: 80 });
    const { run } = system(env);
    run(env.world, tick);
    expect(waiting.path).toBeUndefined();
    const path = ram.path;
    expect(path).toBeDefined();
    for (let t = 0; t < 49; t++) run(env.world, tick);
    expect(ram.path).toBe(path);
    expect(waiting.path).toBeUndefined();
  });

  it('goes KAMIKAZE to one point at the gate with no siege equipment left', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const sword = env.add(0, 1, { x: 51, y: 80 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says.at(-1)).toBe('KAMIKAZE!!');
    // Corner + (3, 3).
    expect(sword.path!.at(-1)).toEqual({ x: 51, y: 59 });
  });

  it('storms in once the gate is open, leaving juggernauts and units fighting or closing in be', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const ram = env.add(5, 1, { x: 51, y: 80 });
    const sword = env.add(0, 1, { x: 53, y: 80 });
    const fighting = env.add(3, 1, { x: 55, y: 80 });
    const foe = env.add(0, 0, { x: 57, y: 80 });
    fighting.target = foe;
    const running = env.add(1, 1, { x: 56, y: 82 });
    running.flee = { x: 0, y: 0 };
    const cannon = env.add(7, 1, { x: 49, y: 82 });
    env.structures.hit(25, 29, 80);
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says.at(-1)).toBe('Storm in!!');
    expect(ram.strike).toBeUndefined();
    expect(ram.path).toBeUndefined();
    // FUN_0040cc70 skips units in state 2 or 6 (fighting, closing in) ...
    expect(fighting.target).toBe(foe);
    expect(fighting.path).toBeUndefined();
    // ... but not units running away, which count as walking.
    expect(running.flee).toBeUndefined();
    expect(running.path).toBeDefined();
    // Corner + (3, -3), the cannon (-4, -2) from there.
    const near = (u: BattleEntity, p: Point) => {
      const end = u.path!.at(-1)!;
      return Math.max(Math.abs(end.x - p.x), Math.abs(end.y - p.y));
    };
    expect(near(sword, { x: 51, y: 53 })).toBeLessThan(3);
    expect(near(cannon, { x: 47, y: 51 })).toBeLessThan(3);
  });

  it('moves every unit closer at first, then one in eight per choice', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    // 64 cells below the approach point (53, 86), within 140 of the castle.
    const swords = Array.from({ length: 16 }, (_, i) =>
      env.add(0, 1, { x: 30 + 2 * i, y: 150 })
    );
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says).toEqual(['Method 0:', 'Move closer']);
    for (const u of swords) {
      const end = u.path!.at(-1)!;
      expect(Math.max(Math.abs(end.x - 53), Math.abs(end.y - 86))).toBeLessThan(
        6
      );
      u.path = undefined;
    }
    // The choice counter is 2 at the second choice: units 6 and 14.
    for (let t = 0; t < 49; t++) run(env.world, tick);
    expect(says.slice(2)).toEqual(['Method 0:', 'Move closer']);
    const sent = swords.flatMap((u, i) => (u.path ? [i] : []));
    expect(sent).toEqual([6, 14]);
  });

  it('passes over walking units when moving closer', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const walking = env.add(0, 1, { x: 40, y: 150 });
    const path = [{ x: 40, y: 151 }];
    walking.path = path;
    const idle = env.add(0, 1, { x: 44, y: 150 });
    const { run } = system(env);
    run(env.world, tick);
    expect(walking.path).toBe(path);
    expect(idle.path).toBeDefined();
  });

  it('moves units far from the castle most of the way to the gate', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    // 160 cells from the castle origin (40, 40).
    const sword = env.add(0, 1, { x: 200, y: 200 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says).toEqual(['Method 0:', 'Move much closer']);
    // Corner (48, 56) + trunc((152, 144) * 0.4) = (108, 113).
    const end = sword.path!.at(-1)!;
    expect(Math.max(Math.abs(end.x - 108), Math.abs(end.y - 113))).toBeLessThan(
      3
    );
  });

  it('sends its crossbowmen at ours by turns, and the others to wait', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    // Ours in both parts of the castle: corner + (-3, 0).
    env.add(1, 0, { x: 45, y: 56 });
    const xbows = [50, 52, 54, 56].map((x) => env.add(1, 1, { x, y: 84 }));
    const sword = env.add(0, 1, { x: 53, y: 86 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says).toEqual([
      'Method 0:',
      "We're in position",
      'Shoot the archers',
    ]);
    const near = (u: BattleEntity, p: Point) => {
      const end = u.path!.at(-1)!;
      return Math.max(Math.abs(end.x - p.x), Math.abs(end.y - p.y));
    };
    const right = { x: 58, y: 65 };
    const left = { x: 43, y: 65 };
    xbows.forEach((u, i) =>
      expect(near(u, i % 2 ? left : right)).toBeLessThan(3)
    );
    expect(near(sword, { x: 51, y: 76 })).toBeLessThan(3);
  });

  it('takes out our units before the gate', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    // Corner + (0, 5).
    env.add(0, 0, { x: 48, y: 61 });
    const sword = env.add(0, 1, { x: 53, y: 86 });
    const xbow = env.add(1, 1, { x: 51, y: 86 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says.at(-1)).toBe('Take out those infront');
    const near = (u: BattleEntity, p: Point) => {
      const end = u.path!.at(-1)!;
      return Math.max(Math.abs(end.x - p.x), Math.abs(end.y - p.y));
    };
    expect(near(sword, { x: 51, y: 62 })).toBeLessThan(3);
    expect(near(xbow, { x: 51, y: 76 })).toBeLessThan(3);
  });

  describe('at a lone tower (FUN_00408140)', () => {
    /** A tower with its corner on cell (120, 120): it gathers at (120, 125). */
    const tower = buildingOf(1, 0, 60, 60);
    const near = (u: BattleEntity, p: Point) => {
      const end = u.path!.at(-1)!;
      return Math.max(Math.abs(end.x - p.x), Math.abs(end.y - p.y));
    };

    it('besieges a manned tower nearer than the castle, without a word', () => {
      const env = setup();
      env.add(0, 0, COURTYARD);
      env.add(1, 0, { x: 123, y: 123 });
      const swords = [0, 2, 4].map((i) =>
        env.add(0, 1, { x: 118 + i, y: 150 })
      );
      const { run, says } = system(env, () => 0.5, [FORT, tower]);
      run(env.world, tick);
      expect(says).toEqual([]);
      // Few enough units: in position, so all walk below the tower.
      for (const u of swords)
        expect(near(u, { x: 120, y: 125 })).toBeLessThan(3);
    });

    it('sends every unit at ours below the tower once in position', () => {
      const env = setup();
      const ours = env.add(1, 0, { x: 120, y: 125 });
      const fighting = env.add(0, 1, { x: 100, y: 140 });
      fighting.target = env.add(0, 0, { x: 100, y: 141 });
      const walking = env.add(0, 1, { x: 140, y: 140 });
      walking.path = [{ x: 140, y: 141 }];
      const { run } = system(env, () => 0.5, [FORT, tower]);
      run(env.world, tick);
      for (const u of [fighting, walking]) {
        expect(u.target).toBe(ours);
        expect(u.path).toBeUndefined();
      }
    });

    it('brings one unit in three closer per choice: below the tower when close, a quarter of the way when far', () => {
      const env = setup();
      env.add(1, 0, { x: 123, y: 123 });
      // 100 cells below the corner: close, not in position.
      const closeBy = Array.from({ length: 12 }, (_, i) =>
        env.add(0, 1, { x: 100 + 2 * i, y: 220 })
      );
      const { run } = system(env, () => 0.5, [FORT, tower]);
      run(env.world, tick);
      // The turn is 1 at the first choice: units 2, 5, 8 and 11.
      const sent = closeBy.flatMap((u, i) => (u.path ? [i] : []));
      expect(sent).toEqual([2, 5, 8, 11]);
      for (const i of sent) {
        expect(near(closeBy[i], { x: 120, y: 125 })).toBeLessThan(5);
      }
    });

    it('brings units from far off a quarter of the way to its corner', () => {
      const env = setup();
      const far = buildingOf(1, 0, 10, 10);
      env.add(1, 0, { x: 23, y: 23 });
      // 180 cells off each way: corner (20, 20) + trunc(0.75 * (180 + i)).
      const swords = Array.from({ length: 12 }, (_, i) =>
        env.add(0, 1, { x: 200 + i, y: 200 })
      );
      const { run } = system(env, () => 0.5, [FORT, far]);
      run(env.world, tick);
      expect(swords[0].path).toBeUndefined();
      expect(near(swords[2], { x: 156, y: 155 })).toBeLessThan(3);
      expect(near(swords[11], { x: 163, y: 155 })).toBeLessThan(5);
    });
  });

  it('waits at a manned building of kind 0, spending a try each choice', () => {
    const env = setup();
    env.add(1, 0, { x: 125, y: 125 });
    const sword = env.add(0, 1, { x: 120, y: 150 });
    const kind0 = buildingOf(0, 22, 60, 60);
    const { run, says } = system(env, () => 0.5, [FORT, kind0]);
    for (let t = 0; t < 49 * CASTLE_TRIES; t++) run(env.world, tick);
    expect(says).toEqual([]);
    expect(sword.path).toBeUndefined();
    // Out of tries: the hunt.
    for (let t = 0; t < 49 * 2; t++) run(env.world, tick);
    expect(sword.path).toBeDefined();
  });

  it('hunts our units from the next choice when no castle has defenders', () => {
    const env = setup();
    // The gate is broken and our last unit stands outside every castle.
    env.structures.hit(25, 29, 255);
    env.add(1, 0, { x: 150, y: 80 });
    const sword = env.add(0, 1, { x: 50, y: 80 });
    const ram = env.add(5, 1, { x: 52, y: 80 });
    const { run, says } = system(env);
    run(env.world, tick);
    expect(says).toEqual([]);
    expect(sword.path).toBeUndefined();
    expect(ram.strike).toBeUndefined();
    for (let t = 0; t < 48; t++) run(env.world, tick);
    expect(sword.path).toBeUndefined();
    run(env.world, tick);
    // 99 cells from the mean (51, 80): half of the way, to (100, 80).
    for (const u of [sword, ram]) {
      const end = u.path!.at(-1)!;
      expect(
        Math.max(Math.abs(end.x - 100), Math.abs(end.y - 80))
      ).toBeLessThan(3);
    }
  });

  it('hunts on, and leaves fighting and walking units be', () => {
    const env = setup();
    const ours = env.add(1, 0, { x: 90, y: 80 });
    const idle = env.add(0, 1, { x: 50, y: 80 });
    const fighting = env.add(0, 1, { x: 52, y: 80 });
    fighting.target = ours;
    const walking = env.add(0, 1, { x: 54, y: 80 });
    const path = [{ x: 54, y: 81 }];
    walking.path = path;
    const { run, says } = system(env);
    for (let t = 0; t < 50; t++) run(env.world, tick);
    // 38 cells from the mean (52, 80): to our unit's cell.
    const end = idle.path!.at(-1)!;
    expect(Math.max(Math.abs(end.x - 90), Math.abs(end.y - 80))).toBeLessThan(
      3
    );
    expect(fighting.path).toBeUndefined();
    expect(fighting.target).toBe(ours);
    expect(walking.path).toBe(path);
    // A defender back in the castle does not end the hunt.
    env.add(0, 0, COURTYARD);
    for (let t = 0; t < 49 * 3; t++) run(env.world, tick);
    expect(says).toEqual([]);
  });

  it(`gives up on castles after ${CASTLE_TRIES} of them and hunts`, () => {
    const env = setup();
    const other = buildingOf(2, 0, 60, 20);
    // One defender who keeps leaving the castle it is besieged in for the other.
    const defender = env.add(0, 0, COURTYARD);
    const courtyards = [COURTYARD, { x: 131, y: 52 }];
    const sword = env.add(0, 1, { x: 90, y: 150 });
    const { run, says } = system(env, () => 0.5, [FORT, other]);
    let chose = 0;
    for (let c = 0; c < CASTLE_TRIES + 2; c++) {
      const at = courtyards[c % 2];
      defender.position = {
        x: at.x * CELL_PX + CELL_PX / 2,
        y: at.y * CELL_PX + CELL_PX / 2,
      };
      sword.path = undefined;
      const before = says.length;
      for (let t = 0; t < 49; t++) run(env.world, tick);
      if (says.length > before) chose++;
    }
    // Every choice took the castle the defender had gone to, up to the last.
    expect(chose).toBe(CASTLE_TRIES);
    // The limit is only reached by running every choice, about 5,000 frames of
    // the whole AI; that takes ~3 s alone but over 12 s on a busy CI runner.
  }, 30_000);

  it('walks a juggernaut up to the gate and rams it open, then goes quiet', () => {
    const env = setup();
    env.add(0, 0, COURTYARD);
    const ram = env.add(5, 1, { x: 51, y: 80 });
    const sword = env.add(0, 1, { x: 53, y: 82 });
    const { run, says } = system(env);
    const rand = () => 0.5;
    const events: UnitEvent[] = [];
    let t = 0;
    for (; t < 120 && isShut(env.gates.list[0]); t += tick) {
      run(env.world, tick);
      strikeSystem(
        env.world,
        tick,
        env.rules,
        STRIKE_RULES,
        env.passable,
        env.doorway,
        undefined,
        rand,
        events
      );
      movementSystem(env.world, tick, env.rules, env.passable, env.doorway);
      combatSystem(env.world, tick, env.rules, rand, events);
      env.siege.land(events);
      events.length = 0;
    }
    expect(isShut(env.gates.list[0])).toBe(false);
    expect(says.filter((l) => l === 'Smash the gate').length).toBeGreaterThan(
      1
    );
    // The swordsman waited out of the way, 20 cells below the gate.
    const at = {
      x: Math.floor(sword.position!.x / CELL_PX),
      y: Math.floor(sword.position!.y / CELL_PX),
    };
    expect(Math.abs(at.y - 76)).toBeLessThan(4);
    // The next choice storms in: the swordsman goes inside, the juggernaut
    // gets no order.
    sword.path = undefined;
    for (let i = 0; i < 49; i++) run(env.world, tick);
    expect(says.at(-1)).toBe('Storm in!!');
    expect(ram.strike).toBeUndefined();
    const end = sword.path!.at(-1)!;
    expect(Math.max(Math.abs(end.x - 51), Math.abs(end.y - 53))).toBeLessThan(
      3
    );
  });
});
