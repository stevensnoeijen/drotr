import type { World } from 'miniplex';

import { findPath, type Passable, type Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';
import { cellOf, footprintCells, type UnitRules } from '~/engine/units/rules';

import type { Building } from '../data/gamedata';
import { CELL_GRID, CELL_PX, GATE_SITES, type CountyMap } from '../formats/map';
import { freeCellNear } from './deploy';
import type { BattleEntity } from './entity';
import { gateCentre, isShut, type BattleGate, type Gates } from './gates';
import { BATTLE_TICK_SECONDS } from './projectiles';
import type { Siege } from './siege';
import { openSiege } from './siege-opening';
import type { Structures } from './structures';
import { isSiegeEquipment } from './unit-rules';

/**
 * The way in the siege AI takes (FUN_004076e0): 0 the gate, 1 the left
 * (west) wall, 2 the right (east) wall, 3 the back (north) wall. Every
 * castle has its gate at the bottom (south).
 */
export type SiegeMethod = 0 | 1 | 2 | 3;

/**
 * The castle layouts the siege AI's tables are indexed by (`0x49771c`, set
 * by FUN_00408640): 0 to 2 the fortifications (kind 2) of styles 0 to 2, 3
 * the strongholds (kind 3) of style 0 or 3, 4 of style 1 or 4, and 5 of
 * style 2 or 5 before the outer gate; inside their outer walls those take
 * layout 2. The EXE has no layout for fortifications of styles 3 to 5.
 */
export type CastleLayout = 0 | 1 | 2 | 3 | 4 | 5;

/** Building kinds (`+8`): 0 is a kind FUN_00407590 gives ground of its own, 1 a lone tower. */
const KIND_0 = 0;
const TOWER = 1;
const FORTIFICATION = 2;
const STRONGHOLD = 3;
/** The ground of a kind-0 building, in tiles from its corner: FUN_00407590 does not read the size table for it. */
const KIND_0_SIZE = 8;

/** The castle layout of a building, or undefined for anything else (FUN_00408640). */
export function castleLayout(
  b: Pick<Building, 'kind' | 'style'>,
  inside = false
): CastleLayout | undefined {
  if (b.kind === FORTIFICATION) {
    return b.style <= 2 ? (b.style as CastleLayout) : undefined;
  }
  if (b.kind !== STRONGHOLD) return undefined;
  const s = b.style % 3;
  return s === 0 ? 3 : s === 1 ? 4 : inside ? 2 : 5;
}

/**
 * Size in tiles of each building kind and style, by `kind * 6 + style`
 * (0x48e960 widths, 0x48e978 heights). They are mostly one more than the
 * building's rect in BUILDING.MAP.
 */
const BUILDING_W = [
  9, 3, 0, 0, 0, 0, 6, 0, 0, 0, 0, 0, 12, 16, 19, 0, 0, 0, 22, 32, 42, 30, 40,
  50,
];
const BUILDING_H = [
  3, 9, 0, 0, 0, 0, 7, 0, 0, 0, 0, 0, 12, 16, 20, 0, 0, 0, 22, 27, 41, 29, 35,
  49,
];
const sizeOf = (b: Pick<Building, 'kind' | 'style'>) => ({
  w: BUILDING_W[b.kind * 6 + b.style] ?? 0,
  h: BUILDING_H[b.kind * 6 + b.style] ?? 0,
});

type PerLayout = readonly [number, number][];
const at = (table: PerLayout, layout: CastleLayout, corner: Point): Point => ({
  x: corner.x + table[layout][0],
  y: corner.y + table[layout][1],
});

/** The wall tile cell each way in shoots at, from the gate corner, per layout: left 0x46abe0, right 0x46ac10, back 0x46ac40. */
export const WALL_AIM: Record<1 | 2 | 3, PerLayout> = {
  1: [
    [-8, -8],
    [-10, -11],
    [-14, -13],
    [-17, -17],
    [-21, -30],
    [-37, -37],
  ],
  2: [
    [12, -8],
    [18, -11],
    [20, -13],
    [22, -16],
    [26, -30],
    [42, -37],
  ],
  3: [
    [3, -15],
    [0, -20],
    [4, -28],
    [3, -34],
    [3, -46],
    [2, -72],
  ],
};
/** Where artillery out of range goes, from the wall it aims at (FUN_0040d5e0, FUN_0040d850, FUN_0040dac0). */
const WALL_APPROACH: Record<1 | 2 | 3, Point> = {
  1: { x: -4, y: 0 },
  2: { x: 5, y: 0 },
  3: { x: 0, y: -5 },
};
/**
 * The point that tells whether the attackers are inside the outer walls
 * (0x46ac70). FUN_00408640 measures from it as it is, not from the gate
 * corner, so it lies by the top left corner of the map. Storming in
 * (FUN_0040cc70) does add the corner: it is where the units go.
 */
const INSIDE_POINT: PerLayout = [
  [3, -3],
  [2, -6],
  [3, -11],
  [3, -12],
  [3, -21],
  [2, -16],
];
/**
 * Where the others wait while the gate is smashed or shot (0x46acd0, by
 * FUN_0040ce50, FUN_0040d000 and FUN_0040cdb0). Layout 5's lies far behind
 * the castle, as in the EXE.
 */
const WAIT_AT_GATE: PerLayout = [
  [3, 20],
  [3, 20],
  [3, 20],
  [4, 24],
  [3, 25],
  [3, -90],
];
/** Where swordsmen and knights back up the wall attack: left 0x46ad00 (FUN_0040cee0), right 0x46ad30 (FUN_0040cf70), back 0x46ad60 (FUN_0040dd20). */
const BACKUP: Record<1 | 2 | 3, PerLayout> = {
  1: [
    [-20, -5],
    [-20, -11],
    [-25, -13],
    [-35, -13],
    [-40, -31],
    [-55, -37],
  ],
  2: [
    [25, -5],
    [30, -10],
    [35, -13],
    [44, -11],
    [47, -30],
    [63, -37],
  ],
  3: [
    [0, -25],
    [0, -34],
    [0, -40],
    [4, -52],
    [4, -69],
    [1, -92],
  ],
};
/** Where crossbowmen go during the wall attack: left 0x46ad90 (FUN_0040d140), right 0x46adc0 (FUN_0040d1d0), back 0x46ae50 (FUN_0040dc90). */
const ARCHERS: Record<1 | 2 | 3, PerLayout> = {
  1: [
    [-10, -3],
    [-11, 0],
    [-11, 0],
    [-12, 5],
    [-12, 5],
    [-12, 5],
  ],
  2: [
    [16, 0],
    [16, 5],
    [16, 5],
    [17, 5],
    [17, 6],
    [17, 5],
  ],
  3: [
    [-2, -18],
    [0, -24],
    [0, -30],
    [1, -37],
    [-1, -49],
    [2, -74],
  ],
};

/**
 * The front of the gate (0x46aca0), per layout. KAMIKAZE (FUN_0040d380)
 * sends every unit to its x on both axes, as the EXE reads it.
 */
const FRONT: PerLayout = [
  [3, 6],
  [3, 6],
  [3, 6],
  [3, 6],
  [2, 5],
  [3, 6],
];
/** Where our crossbowmen in the castle are shot from, per layout: left 0x46adf0, right 0x46ae20 (FUN_0040d260). */
const SHOOT_ARCHERS: Record<'left' | 'right', PerLayout> = {
  left: [
    [-5, 9],
    [-5, 9],
    [-5, 9],
    [-6, 10],
    [-6, 10],
    [-6, 10],
  ],
  right: [
    [10, 9],
    [10, 9],
    [10, 9],
    [11, 9],
    [11, 9],
    [11, 9],
  ],
};
/** Where catapults and cannons storm in, from where the others go (FUN_0040cc70). */
const STORM_ARTILLERY = { x: -4, y: -2 };

/** The first cell of a gate's doors, from its corner: what juggernauts and the gate's artillery attack (FUN_0040d3d0, FUN_0040d4d0). */
const DOORS = { x: 2, y: 2 };
/** Where juggernauts out of range go, from the gate corner (FUN_0040d3d0): right in front of the doors. */
const RAM_SPOT = { x: 2, y: 3 };
/** Where artillery out of range of the gate goes, from its corner (FUN_0040d4d0). */
const GATE_ARTILLERY_SPOT = { x: 3, y: 7 };
/** How much further than its reach entry artillery may be from a wall and still count as in range (FUN_00408640). */
const WALL_RANGE_EXTRA = 3;
/** Share of the attackers (FUN_00408640: `count * 0.3`). */
const SHARE = 0.3;
/** Cells from the inside point (FUN_00408640). */
const INSIDE_CELLS = 30;
/** Cells from the approach point within which a unit is in position (FUN_00408640, `> 0x3c`). */
const IN_POSITION_CELLS = 60;
/** Cells from the castle's origin within which a unit is close (FUN_00408640, `> 0x8c`). */
const CLOSE_CELLS = 140;

/**
 * Where each way in gathers its units before the attack, from the gate
 * corner, per layout: the gate 0x46aeb0, left 0x46aee0, right 0x46af10, back
 * 0x46ae80. Copied as the EXE has them: in layouts 1 and 2 the gate's point
 * lies left of the castle, the left wall's right of it and the right wall's
 * before the gate.
 */
export const APPROACH: Record<SiegeMethod, PerLayout> = {
  0: [
    [5, 30],
    [-30, -5],
    [-30, -5],
    [4, 25],
    [4, 25],
    [4, 25],
  ],
  1: [
    [-30, -5],
    [35, -5],
    [35, -5],
    [-40, -18],
    [-40, -36],
    [-55, -37],
  ],
  2: [
    [30, -5],
    [5, 30],
    [5, 30],
    [45, -17],
    [52, -30],
    [65, -37],
  ],
  3: [
    [5, -30],
    [0, -40],
    [0, -50],
    [5, -56],
    [7, -73],
    [2, -96],
  ],
};

const SWORDSMEN = 0;
const CROSSBOWMEN = 1;
const KNIGHTS = 3;
const JUGGERNAUT = 5;
const CATAPULT = 6;
const CANNON = 7;
const ARTILLERY = [CATAPULT, CANNON] as const;
/** Every unit type, for the orders that go to all units. */
const ALL_TYPES = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
/** Every unit type but swordsmen and knights (FUN_0040d090). */
const NOT_SK = [1, 2, 4, 5, 6, 7, 8] as const;
/** "Move much closer" sends each unit to the gate corner less this share of its way from it (FUN_0040e0f0, `0x469038`). */
const MUCH_CLOSER = -0.4;
/** The move-closer orders reach one unit in this many per choice (FUN_0040de80: `(i + frame) & 7`). */
const CLOSER_EVERY = 8;
/** The choice counter (`0x756448`) runs 0 to 9 (FUN_0044af60). */
const CHOICE_TURNS = 10;

/** Where our units count as before the gate, from its corner: x from, x to, y from, y to (FUN_00408640, every layout). */
const FRONT_AREA = [-6, 13, 3, 10] as const;
/** Where our crossbowmen count as in the castle, from the gate corner (FUN_00408640, every layout): `0x497060`, `0x497088`. */
const ARCHER_AREAS = [
  [-3, -1, 0, 2],
  [-7, 9, 0, 2],
] as const;

/** Distance in cells along the longer axis (FUN_00454ed0). */
const cells = (a: Point, b: Point) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
const plus = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
/** Whether a cell lies in `[x0, x1) × [y0, y1)` from the corner. */
const within = (
  c: Point,
  corner: Point,
  [x0, x1, y0, y1]: readonly [number, number, number, number]
) =>
  c.x >= corner.x + x0 &&
  c.x < corner.x + x1 &&
  c.y >= corner.y + y0 &&
  c.y < corner.y + y1;

/**
 * The survey's 30% rule (FUN_00408640): fewer than `count * 0.3` of the
 * units are more than `range` cells from the point.
 */
export function fewAway(
  units: readonly Point[],
  point: Point,
  range: number
): boolean {
  const away = units.filter((u) => cells(u, point) > range).length;
  return away < units.length * SHARE;
}
/** A roll of the EXE's FUN_00421a40(n): 0 to n - 1. */
const roll = (rand: () => number, n: number) => Math.floor(rand() * n);

/** Mean cell of the units, rounded towards zero as the EXE's integer division does. */
const meanCell = (units: readonly Point[]): Point => ({
  x: Math.trunc(units.reduce((s, u) => s + u.x, 0) / units.length),
  y: Math.trunc(units.reduce((s, u) => s + u.y, 0) / units.length),
});

/**
 * The way into a castle (FUN_004076e0), from the side of it its units are
 * on: the gate when they are below it, a side wall when they are left or
 * right of it, the back wall when they are above it. One time in ten it takes
 * another way instead, either of two, half and half. Strongholds of styles 3
 * to 5 always go for the gate. With no units it picks any.
 */
export function chooseMethod(
  castle: Pick<Building, 'kind' | 'style' | 'x' | 'y'>,
  units: readonly Point[],
  rand: () => number
): SiegeMethod {
  if (!units.length) return roll(rand, 4) as SiegeMethod;
  const mean = meanCell(units);
  const { w, h } = sizeOf(castle);
  const dx = mean.x - 2 * ((w >> 1) + castle.x);
  const dy = mean.y - 2 * ((h >> 1) + castle.y);
  /** `first`, or one time in ten `low` or `high` (FUN_00421a40(100) < 10, then > 49). */
  const pick = (
    first: SiegeMethod,
    low: SiegeMethod,
    high: SiegeMethod
  ): SiegeMethod =>
    roll(rand, 100) < 10 ? (roll(rand, 100) > 49 ? high : low) : first;
  let method: SiegeMethod;
  if (dx < 0 && Math.abs(dy) <= Math.abs(dx)) method = pick(1, 0, 3);
  else if (dy > 0 && Math.abs(dy) >= Math.abs(dx)) method = pick(0, 1, 2);
  else if (dx > 0 && Math.abs(dx) >= Math.abs(dy)) method = pick(2, 0, 3);
  else method = pick(3, 1, 2);
  return castle.kind === STRONGHOLD && castle.style > 2 ? 0 : method;
}

/**
 * Whether a living defender stands on a building's ground (FUN_00407590):
 * its tiles, from 4 cells before its corner, with the size of the EXE's
 * table, or 8 tiles each way for kind 0. The table has no size for towers
 * of style 1 and up, so their ground is only the 4 cells before the corner.
 */
export function isManned(
  castle: Pick<Building, 'kind' | 'style' | 'x' | 'y'>,
  defenders: readonly Point[]
): boolean {
  const { w, h } =
    castle.kind === KIND_0
      ? { w: KIND_0_SIZE, h: KIND_0_SIZE }
      : sizeOf(castle);
  const x0 = Math.max(0, 2 * castle.x - 4);
  const y0 = Math.max(0, 2 * castle.y - 4);
  const x1 = Math.min(CELL_GRID, 2 * (castle.x + w));
  const y1 = Math.min(CELL_GRID, 2 * (castle.y + h));
  return defenders.some((d) => d.x >= x0 && d.x < x1 && d.y >= y0 && d.y < y1);
}

/**
 * The castle to besiege (FUN_00407920): the nearest building of any kind
 * that still has a defender in it. Like the EXE it measures from the
 * building's corner in tiles to the units' mean in cells.
 */
export function chooseCastle(
  buildings: readonly Building[],
  units: readonly Point[],
  defenders: readonly Point[]
): number | undefined {
  if (!units.length) return undefined;
  const mean = meanCell(units);
  let best: number | undefined;
  let bestCells = 10000;
  buildings.forEach((b, i) => {
    if (!isManned(b, defenders)) return;
    const d = cells(b, mean);
    if (d < bestCells) {
      bestCells = d;
      best = i;
    }
  });
  return best;
}

/**
 * FUN_00407920 gives up after this many castles chosen (`0x7a0efc`), or at
 * once when no castle has a defender: the AI then hunts our units for the
 * rest of the battle (FUN_0044af60 calls FUN_00407aa0 instead).
 */
export const CASTLE_TRIES = 100;

/**
 * How far the hunt (FUN_00407aa0) sends the attackers towards our nearest
 * unit, by its distance in cells: over 200 a quarter of the way (`0x469010`,
 * −0.25), over 100 a third (`0x469018`), over 50 half (`0x469020`), and
 * otherwise all the way, to its cell.
 */
const HUNT_STEPS = [
  [200, -0.25],
  [100, -1 / 3],
  [50, -0.5],
] as const;
/** The hunt's way out when a unit finds no path: this many cells and a roll of 35 more (FUN_00407aa0: `rand(35) + 15`). */
const HUNT_FALLBACK_CELLS = 15;
const HUNT_FALLBACK_ROLL = 35;

/** Where the hunt (FUN_00407aa0) sends the attackers. */
export interface Hunt {
  /** Index of our unit it goes for: the nearest to the attackers' mean. */
  target: number;
  /** Its distance from that mean in cells (FUN_00454ed0). */
  distance: number;
  /** Where every attacker walks. */
  goal: Point;
  /** Where a unit that finds no path to `goal` walks instead. */
  fallback: Point;
}

/**
 * The hunt (FUN_00407aa0), once the siege AI has no castle left to besiege.
 * From the attackers' mean cell (not rounded) it takes our nearest unit and
 * sends every attacker part of the way to it, or to its cell once within 50
 * cells. A unit that finds no path walks `step` cells from the mean towards
 * it instead, along the direction divided by its length in steps
 * (|dx| + |dy|, each rounded towards zero). Every point is rounded towards
 * zero, as the EXE's `__ftol` does.
 */
export function huntGoal(
  attackers: readonly Point[],
  ours: readonly Point[],
  step: number
): Hunt | undefined {
  if (!attackers.length || !ours.length) return undefined;
  const mx = attackers.reduce((s, u) => s + u.x, 0) / attackers.length;
  const my = attackers.reduce((s, u) => s + u.y, 0) / attackers.length;
  let target = -1;
  let distance = 10000;
  ours.forEach((o, i) => {
    const d = Math.max(
      Math.abs(Math.trunc(mx - o.x)),
      Math.abs(Math.trunc(my - o.y))
    );
    if (d < distance) {
      distance = d;
      target = i;
    }
  });
  const t = ours[target];
  const dx = t.x - mx;
  const dy = t.y - my;
  const length = Math.abs(Math.trunc(dx)) + Math.abs(Math.trunc(dy));
  const ux = length ? dx / length : 0;
  const uy = length ? dy / length : 0;
  const fallback = {
    x: Math.trunc(ux * step + mx),
    y: Math.trunc(uy * step + my),
  };
  const factor = HUNT_STEPS.find(([over]) => distance > over)?.[1];
  const goal =
    factor === undefined
      ? { x: t.x, y: t.y }
      : {
          x: Math.trunc(mx - (t.x - mx) * factor),
          y: Math.trunc(my - (t.y - my) * factor),
        };
  return { target, distance, goal, fallback };
}

/** Attackers over this many cells from a lone tower that still leave them in position (FUN_00408140: fewer than 10 over 60 cells). */
const TOWER_AWAY = 10;
/** Where the attackers gather at a lone tower, and what they attack there, from its corner (FUN_00408140). */
const TOWER_SPOT = { x: 0, y: 5 };
/** Far from a lone tower each attacker walks to its corner less this share of its way from it, a quarter of the way (FUN_00408140, `0x469028`). */
const TOWER_CLOSER = -0.75;
/** The orders that bring the attackers to a lone tower reach one unit in this many per choice (FUN_00408140: `(i + turn) % 3`). */
const TOWER_EVERY = 3;
/** A unit that finds no path walks up to this many cells off on each axis instead (FUN_00408140: `rand(20) - 10`). */
const TOWER_FALLBACK = 10;

/** What the siege AI knows of a lone tower before each choice (FUN_00408140). */
export interface TowerSurvey {
  /** Its corner in cells (`0x496fb4`, `0x496fb8`). */
  corner: Point;
  /** Where its attackers gather, and what they attack there: 5 cells below the corner. */
  spot: Point;
  /** Fewer than 10 of its units are over 60 cells from the corner (`0x497744`). */
  inPosition: boolean;
  /** Fewer than 10 of its units are over 140 cells from the corner (`0x497748`). */
  close: boolean;
}

/**
 * The siege AI's look at a lone tower (FUN_00408140). Unlike a castle's
 * survey it counts units, not a share of them: fewer than 10 away.
 */
export function surveyTower(
  tower: Pick<Building, 'x' | 'y'>,
  attackers: readonly Point[]
): TowerSurvey {
  const corner = { x: tower.x * 2, y: tower.y * 2 };
  const away = (range: number) =>
    attackers.filter((u) => cells(u, corner) > range).length < TOWER_AWAY;
  return {
    corner,
    spot: plus(corner, TOWER_SPOT),
    inPosition: away(IN_POSITION_CELLS),
    close: away(CLOSE_CELLS),
  };
}

/** A living attacker as the survey sees it: its type and first cell. */
export interface Attacker {
  type: number;
  cell: Point;
}

/** What the siege AI knows of the castle before each choice (FUN_00408640). */
export interface SiegeSurvey {
  layout: CastleLayout;
  /** Top left cell of the gate block it goes for (`0x496fb4`, `0x496fb8`). */
  corner: Point;
  /** That gate. */
  gate?: BattleGate;
  /** Its living units per type (`0x4976f8`). */
  counts: number[];
  /** A way leads from before the gate into the castle (`0x497750`). */
  opening: boolean;
  /** It is inside the outer walls of a castle with two gates (`0x497724`), so it goes for the inner gate. */
  inside: boolean;
  /** The gate is intact and its doors are shut (`0x49772c`). */
  gateShut: boolean;
  /** Some catapult or cannon is in range of the gate (`0x497730`). */
  artilleryAtGate: boolean;
  /** Some juggernaut is at the doors (`0x497734`). */
  ramAtGate: boolean;
  /** Some catapult or cannon is in range of the wall of each way in (`0x497738`, `0x49773c`, `0x497740`). */
  artilleryAtWall: Record<1 | 2 | 3, boolean>;
  /** Fewer than 30% of its units are over 60 cells from the way in's approach point (`0x497744`). */
  inPosition: boolean;
  /** Fewer than 30% of its units are over 140 cells from the castle's origin (`0x497748`). */
  close: boolean;
  /** One of our units stands before the gate (`0x497728`). */
  frontOccupied: boolean;
  /** Our crossbowmen in the two parts of the castle the AI looks at (`0x497064`, `0x49708c`). */
  ourArchers: readonly [number, number];
}

export interface SurveyInput {
  castle: Building;
  /** Index of the castle among the county's buildings, as the gates name it. */
  castleIndex: number;
  /** Whether the last survey found its units inside the outer walls. */
  inside: boolean;
  /** The way in, whose approach point tells whether the units are in position. */
  method: SiegeMethod;
  attackers: readonly Attacker[];
  /** Our living units, as the survey sees them. */
  defenders: readonly Attacker[];
  gates: readonly BattleGate[];
  passable: Passable;
  doorway?: Passable;
  /** The reach entry (0x492518) of a unit type, upgraded column, as the survey reads it. */
  reach: (type: number) => number;
}

/**
 * The siege AI's survey of a castle (FUN_00408640). Returns undefined for a
 * castle the EXE has no gate site for. Of our units in the parts of the
 * castle it keeps only the crossbowmen, the only ones the choice reads.
 */
export function surveyCastle(input: SurveyInput): SiegeSurvey | undefined {
  const { castle, attackers, reach } = input;
  const sites = GATE_SITES[castle.kind]?.[castle.style];
  const layout0 = castleLayout(castle, input.inside);
  if (!sites?.length || layout0 === undefined) return undefined;
  const twoGates = sites.length > 1;
  const cornerOf = (i: number): Point => ({
    x: 2 * (castle.x + sites[i].x),
    y: 2 * (castle.y + sites[i].y),
  });
  const gateAt = (corner: Point) =>
    input.gates.find(
      (g) =>
        g.building === input.castleIndex &&
        g.cells.some(
          (c) =>
            c.x >= corner.x &&
            c.x < corner.x + 6 &&
            c.y >= corner.y &&
            c.y < corner.y + 4
        )
    );

  const counts = Array<number>(9).fill(0);
  for (const a of attackers) counts[a.type] = (counts[a.type] ?? 0) + 1;

  // The gate block of this survey follows the last survey's finding.
  const corner = cornerOf(twoGates && input.inside ? 1 : 0);
  const layout = layout0;
  const from = plus(corner, { x: 1, y: 3 });
  const to = plus(corner, { x: 1, y: -4 });
  const way =
    input.passable(from.x, from.y) && input.passable(to.x, to.y)
      ? findPath(input.passable, CELL_GRID, from, to, undefined, input.doorway)
      : null;
  const opening = !!way;

  let inside = input.inside;
  if (twoGates && !inside) {
    const point = { x: INSIDE_POINT[layout][0], y: INSIDE_POINT[layout][1] };
    const outer = gateAt(cornerOf(0));
    inside =
      fewAway(
        attackers.map((a) => a.cell),
        point,
        INSIDE_CELLS
      ) ||
      (opening && !!outer && outer.state !== 0);
  }
  const gate = gateAt(twoGates && inside ? cornerOf(1) : corner);
  const gateShut = !!gate && isShut(gate);

  const doors = plus(corner, DOORS);
  const wallAt = (m: 1 | 2 | 3) => at(WALL_AIM[m], layout, corner);
  const artilleryAtWall = { 1: false, 2: false, 3: false };
  let artilleryAtGate = false;
  let ramAtGate = false;
  for (const a of attackers) {
    if (a.type === CATAPULT || a.type === CANNON) {
      if (cells(a.cell, doors) <= reach(a.type)) artilleryAtGate = true;
      for (const m of [1, 2, 3] as const) {
        if (cells(a.cell, wallAt(m)) <= reach(a.type) + WALL_RANGE_EXTRA) {
          artilleryAtWall[m] = true;
        }
      }
    }
    if (a.type === JUGGERNAUT && cells(a.cell, doors) <= reach(a.type)) {
      ramAtGate = true;
    }
  }
  const unitCells = attackers.map((a) => a.cell);
  const ourCrossbowmen = input.defenders.filter((d) => d.type === CROSSBOWMEN);
  return {
    layout,
    corner,
    gate,
    counts,
    opening,
    inside,
    gateShut,
    artilleryAtGate,
    ramAtGate,
    artilleryAtWall,
    inPosition: fewAway(
      unitCells,
      at(APPROACH[input.method], layout, corner),
      IN_POSITION_CELLS
    ),
    close: fewAway(
      unitCells,
      { x: 2 * castle.x, y: 2 * castle.y },
      CLOSE_CELLS
    ),
    frontOccupied: input.defenders.some((d) =>
      within(d.cell, corner, FRONT_AREA)
    ),
    ourArchers: [
      ourCrossbowmen.filter((d) => within(d.cell, corner, ARCHER_AREAS[0]))
        .length,
      ourCrossbowmen.filter((d) => within(d.cell, corner, ARCHER_AREAS[1]))
        .length,
    ],
  };
}

/**
 * One order of the siege AI: the units of `types` walk to `move`, attack
 * the structure on `strike`, or each walk to `toward` less `factor` of its
 * way from there, or take turns over the points of `moveEach`. A `closer`
 * order is one of the move-closer orders, which pass over walking units and
 * reach only some units at a time. A `steady` order passes over units that
 * are fighting or closing in on a target (the EXE's states 2 and 6, in
 * FUN_0040cc70 and FUN_0040d260).
 */
export type SiegeOrder =
  | { types: readonly number[]; move: Point; closer?: true; steady?: true }
  | { types: readonly number[]; moveEach: readonly Point[]; steady: true }
  | { types: readonly number[]; strike: Point }
  | {
      types: readonly number[];
      toward: Point;
      factor: number;
      closer: true;
    };

/** What the siege AI does after a survey: its debug lines (FUN_00407450) and its orders. */
export interface SiegeChoice {
  says: string[];
  orders: SiegeOrder[];
}

/**
 * Storming in (FUN_0040cc70): swordsmen, crossbowmen and knights walk to
 * the inside point, catapults and cannons a little before it. Juggernauts
 * get no order.
 */
const storm = (layout: CastleLayout, corner: Point): SiegeOrder[] => {
  const inside = at(INSIDE_POINT, layout, corner);
  return [
    { types: [SWORDSMEN, CROSSBOWMEN, KNIGHTS], move: inside, steady: true },
    { types: ARTILLERY, move: plus(inside, STORM_ARTILLERY), steady: true },
  ];
};

/**
 * "Shoot the archers" (FUN_0040d260): crossbowmen walk to shoot our
 * crossbowmen in the castle, from the left for the first part and from the
 * right for the second. With both, they take turns, starting on the right.
 */
const shootArchers = (
  [left, right]: readonly [number, number],
  layout: CastleLayout,
  corner: Point
): SiegeOrder => {
  const l = at(SHOOT_ARCHERS.left, layout, corner);
  const r = at(SHOOT_ARCHERS.right, layout, corner);
  const moveEach = left && right ? [r, l] : left ? [l] : [r];
  return { types: [CROSSBOWMEN], moveEach, steady: true };
};

/** KAMIKAZE (FUN_0040d380): every unit walks to (k, k) of the corner, k the x of the front of the gate. */
const kamikaze = (layout: CastleLayout, corner: Point): SiegeOrder => {
  const k = FRONT[layout][0];
  return { types: ALL_TYPES, move: plus(corner, { x: k, y: k }) };
};

/**
 * Where "Move much closer" sends a unit (FUN_0040e0f0): per axis, the point
 * less `factor` of the unit's way from it, rounded towards zero. With the
 * EXE's −0.4 that is 60% of the way to the point.
 */
export function muchCloser(unit: Point, point: Point, factor: number): Point {
  return {
    x: point.x - Math.trunc((unit.x - point.x) * factor),
    y: point.y - Math.trunc((unit.y - point.y) * factor),
  };
}

/**
 * The cell artillery shoots for a way in over a wall (FUN_0040d5e0,
 * FUN_0040d850, FUN_0040dac0). On a stronghold the side walls are two tiles
 * thick: it shoots the inner tile while it stands, then the outer one, then
 * the tile beyond. The back wall takes the same turns in every castle.
 */
export function wallAim(
  method: 1 | 2 | 3,
  survey: Pick<SiegeSurvey, 'layout' | 'corner'>,
  castle: Pick<Building, 'kind'>,
  standing: (tx: number, ty: number) => boolean
): Point {
  const p = at(WALL_AIM[method], survey.layout, survey.corner);
  const tx = p.x >> 1;
  const ty = p.y >> 1;
  if (method === 3) {
    if (standing(tx, ty + 1)) return { x: p.x, y: p.y + 2 };
    return standing(tx, ty) ? p : { x: p.x, y: p.y + 4 };
  }
  if (castle.kind !== STRONGHOLD) return p;
  if (method === 1) {
    if (standing(tx + 1, ty)) return { x: p.x + 2, y: p.y };
    return standing(tx, ty) ? p : { x: p.x + 4, y: p.y };
  }
  if (standing(tx - 1, ty)) return { x: p.x - 1, y: p.y };
  return standing(tx, ty) ? p : { x: p.x - 3, y: p.y };
}

/**
 * The siege AI's choice after a survey (FUN_0040e1e0). Until its units are
 * in position it only moves them closer: to the way in's approach point
 * once they are close to the castle ("Move closer", FUN_0040de80,
 * FUN_0040df50, FUN_0040e020, FUN_0040ddb0), else most of the way to the
 * gate corner ("Move much closer", FUN_0040e0f0). Methods 1 to 3 spell both
 * with two dots. Then, at the gate, it first deals with our units before
 * it and our crossbowmen in the castle, and storms in once the gate is
 * open; at a wall it storms in through any opening.
 */
export function chooseSiege(
  method: SiegeMethod,
  survey: SiegeSurvey,
  castle: Pick<Building, 'kind'>,
  standing: (tx: number, ty: number) => boolean
): SiegeChoice {
  const { counts, layout, corner } = survey;
  const says = [`Method ${method}:`];
  if (!survey.inPosition) {
    const dots = method === 0 ? '' : '..';
    if (survey.close) {
      says.push(`Move closer${dots}`);
      const move = at(APPROACH[method], layout, corner);
      return { says, orders: [{ types: ALL_TYPES, move, closer: true }] };
    }
    says.push(`Move much closer${dots}`);
    return {
      says,
      orders: [
        { types: ALL_TYPES, toward: corner, factor: MUCH_CLOSER, closer: true },
      ],
    };
  }
  says.push("We're in position");
  const orders: SiegeOrder[] = [];
  const rams = counts[JUGGERNAUT] > 0;
  const artillery = counts[CATAPULT] > 0 || counts[CANNON] > 0;
  const doors = plus(corner, DOORS);
  const wait = at(WAIT_AT_GATE, layout, corner);
  const smash = () => {
    says.push('Smash the gate');
    orders.push(
      survey.ramAtGate
        ? { types: [JUGGERNAUT], strike: doors }
        : { types: [JUGGERNAUT], move: plus(corner, RAM_SPOT) }
    );
  };
  const archers = survey.ourArchers[0] > 0 || survey.ourArchers[1] > 0;
  if (method === 0) {
    if (survey.frontOccupied) {
      const front = at(FRONT, layout, corner);
      if (!counts[SWORDSMEN] && !counts[KNIGHTS]) {
        says.push('All to the front');
        return { says, orders: [{ types: ALL_TYPES, move: front }] };
      }
      says.push('Take out those infront');
      // FUN_0040d000 and FUN_0040cdb0 then send the crossbowmen and cannons
      // to the same waiting place again.
      orders.push(
        { types: [SWORDSMEN, KNIGHTS], move: front },
        { types: NOT_SK, move: wait }
      );
      return { says, orders };
    }
    if (archers && counts[CROSSBOWMEN] > 0) {
      says.push('Shoot the archers');
      orders.push(
        shootArchers(survey.ourArchers, layout, corner),
        { types: [SWORDSMEN, KNIGHTS], move: wait },
        { types: [CANNON], move: wait }
      );
      return { says, orders };
    }
    if (!survey.gateShut) {
      says.push('Storm in!!');
      return { says, orders: storm(layout, corner) };
    }
    says.push('The gate is closed');
    // Never true here, after the check above, but kept as the EXE has it.
    if (survey.frontOccupied) return { says, orders };
    if (rams) {
      smash();
      orders.push(
        { types: [SWORDSMEN, KNIGHTS], move: wait },
        { types: [CROSSBOWMEN], move: wait },
        { types: [CANNON], move: wait }
      );
      return { says, orders };
    }
    if (!artillery) {
      says.push('KAMIKAZE!!');
      return { says, orders: [kamikaze(layout, corner)] };
    }
    says.push('Shoot the gate');
    orders.push(
      survey.artilleryAtGate
        ? { types: ARTILLERY, strike: doors }
        : { types: ARTILLERY, move: plus(corner, GATE_ARTILLERY_SPOT) },
      { types: [SWORDSMEN, KNIGHTS], move: wait },
      { types: [CROSSBOWMEN], move: wait }
    );
    return { says, orders };
  }
  if (survey.opening) {
    says.push("There's a opening");
    orders.push(...storm(layout, corner));
    // On the side walls it also shoots our crossbowmen, without a line.
    if (method !== 3 && archers) {
      orders.push(shootArchers(survey.ourArchers, layout, corner));
    }
    return { says, orders };
  }
  says.push('No opening in sight');
  if (artillery) {
    says.push('Shoot the wall');
    if (survey.artilleryAtWall[method]) {
      says.push('Wall in range');
      orders.push({
        types: ARTILLERY,
        strike: wallAim(method, survey, castle, standing),
      });
    } else {
      says.push('Wall not in range');
      orders.push({
        types: ARTILLERY,
        move: plus(at(WALL_AIM[method], layout, corner), WALL_APPROACH[method]),
      });
    }
  }
  if (counts[CROSSBOWMEN] > 0) {
    says.push(method === 3 ? 'Archers, Move close' : 'Move archers to tower');
    orders.push({
      types: [CROSSBOWMEN],
      move: at(ARCHERS[method], layout, corner),
    });
  }
  if (rams) smash();
  if (!artillery && !rams) {
    says.push('KAMIKAZE!');
    orders.push(kamikaze(layout, corner));
    return { says, orders };
  }
  if (counts[SWORDSMEN] > 0 || counts[KNIGHTS] > 0) {
    says.push(
      `S & K Backup to ${method === 1 ? 'left' : method === 2 ? 'right' : 'back'}`
    );
    orders.push({
      types: [SWORDSMEN, KNIGHTS],
      move: at(BACKUP[method], layout, corner),
    });
  }
  return { says, orders };
}

/** Battle ticks between the siege AI's choices once it has started (FUN_0044af60). */
export const SIEGE_CHOICE_TICKS = 49;

export interface SiegeAiOptions {
  gates: Gates;
  siege: Siege;
  structures: Pick<Structures, 'state'>;
  buildings: readonly Building[];
  map: CountyMap;
  rules: UnitRules;
  passable: Passable;
  doorway?: Passable;
  /** The reach entry (0x492518) of a unit type, upgraded column. */
  reach: (type: number) => number;
  rand?: () => number;
  /**
   * Whether the battle has only just begun, so that the attackers are put
   * down near the castle on the first tick (FUN_0040e820). Not for a saved
   * battle, or one whose armies are placed on purpose.
   */
  opening?: boolean;
  /** Hears the AI's debug lines (FUN_00407450). */
  log?: (line: string) => void;
}

/**
 * The enemy's siege of our castle (FUN_0044af60), once per battle tick. On
 * its first tick, which is its first call, every attacker turns berserk and
 * a battle just begun puts them down near the castle (FUN_0040e820). Then
 * on that tick and every 49 ticks after it (its counter goes back to 2
 * after a choice, and chooses when one less is a multiple of 50) it surveys
 * the castle it besieges and chooses what to do. It takes a castle, and a
 * way in, again when the one it besieges has no defender left, and hunts
 * our units (FUN_00407aa0) once no castle has one. Returns the system,
 * which keeps its own clock.
 */
export function createSiegeSystem(opts: SiegeAiOptions) {
  const { gates, siege, rules, passable, doorway, map } = opts;
  const rand = opts.rand ?? Math.random;
  /** The EXE's call counter (`0x7a0ee8`), 1 before the first tick. */
  let calls = 1;
  /**
   * The counter the move-closer orders take turns by (`0x756448`). Despite
   * its use it counts choices, not frames: FUN_0044af60 adds one before each
   * choice and wraps it from 9 to 0.
   */
  let frame = 0;
  /**
   * The next move-closer order reaches every unit (`0x492244`): set at the
   * start of the battle (FUN_0044a4e0), cleared after each move-closer.
   */
  let everyone = true;
  let clock = 0;
  let castle: number | undefined;
  /** Castles chosen so far (`0x7a0efc`). */
  let tries = 0;
  /** Out of castles: the AI hunts our units (FUN_00407aa0) for the rest of the battle. */
  let hunting = false;
  let method: SiegeMethod = 0;
  let inside = false;

  const cellOfUnit = (u: BattleEntity) => cellOf(rules, u.position!);

  /**
   * Siege equipment at our nearest shut gate, and the others before it: what
   * the remake does at a castle the EXE has no gate site for.
   */
  const marchOnNearestGate = (units: BattleEntity[]) => {
    const shut = gates.list
      .map((_, i) => i)
      .filter((i) => isShut(gates.list[i]));
    if (!shut.length) return;
    for (const u of units) {
      if (u.target || u.strike || u.path?.length || u.flee) continue;
      const cellsTo = (i: number) => {
        const c = gateCentre(gates.list[i]);
        return Math.hypot(
          u.position!.x / CELL_PX - c.x,
          u.position!.y / CELL_PX - c.y
        );
      };
      const nearest = [...shut].sort((a, b) => cellsTo(a) - cellsTo(b));
      if (
        isSiegeEquipment(u) &&
        nearest.some((i) => siege.order([u], gates.list[i].cells[0]))
      ) {
        continue;
      }
      if (cellsTo(nearest[0]) < 4) continue;
      u.path = gates.pathTo(u, nearest[0]);
    }
  };

  /** Clamps a cell to the map, as the EXE's orders do. */
  const onMap = (p: Point): Point => ({
    x: Math.max(0, Math.min(CELL_GRID - 1, p.x)),
    y: Math.max(0, Math.min(CELL_GRID - 1, p.y)),
  });

  /**
   * Sends the units to free cells around `spot`, fighting or fleeing ones
   * too, as FUN_00407520 sets every one walking (state 1, which skips the
   * target scan until it arrives). Units already there or on their way are
   * not sent again. Returns the units that found no path.
   */
  const moveAll = (
    units: BattleEntity[],
    spotIn: Point,
    taken: Set<string>
  ): BattleEntity[] => {
    const stuck: BattleEntity[] = [];
    const spot = onMap(spotIn);
    const near = Math.max(2, Math.ceil(Math.sqrt(units.length)));
    const sorted = [...units].sort(
      (a, b) => cells(cellOfUnit(a), spot) - cells(cellOfUnit(b), spot)
    );
    for (const u of sorted) {
      const end = u.path?.length ? u.path[u.path.length - 1] : cellOfUnit(u);
      if (!u.strike && cells(end, spot) <= near) {
        taken.add(`${end.x},${end.y}`);
        continue;
      }
      const size = rules.footprint(u.unit!.type);
      const goal = freeCellNear(map, null, spot.x, spot.y, taken, size) ?? spot;
      const path = findPath(
        passable,
        CELL_GRID,
        cellOfUnit(u),
        goal,
        undefined,
        doorway
      );
      if (!path) {
        stuck.push(u);
        continue;
      }
      taken.add(`${goal.x},${goal.y}`);
      u.path = path;
      u.target = undefined;
      u.flee = undefined;
      u.strike = undefined;
      u.hold = false;
      u.patrol = undefined;
      u.forcedMove = true;
      u.attackMove = false;
    }
    return stuck;
  };

  /**
   * The hunt (FUN_00407aa0): every attacker that is not walking, fighting
   * or closing in on a target (states 1, 2 and 6; running away is walking in
   * the EXE) walks towards our nearest unit, or `fallback` cells from its
   * mean when it finds no path.
   */
  const hunt = (units: BattleEntity[], ours: readonly Point[]) => {
    const step = HUNT_FALLBACK_CELLS + roll(rand, HUNT_FALLBACK_ROLL);
    const h = huntGoal(units.map(cellOfUnit), ours, step);
    if (!h) return;
    const free = units.filter((u) => !u.path?.length && !u.target && !u.flee);
    const taken = new Set<string>();
    moveAll(moveAll(free, h.goal, taken), h.fallback, taken);
  };

  /**
   * The siege of a lone tower (FUN_00408140). In position, every attacker
   * attacks our unit on the spot below the tower, or walks there
   * (FUN_00459b80). Before that one unit in three per choice that is not
   * walking walks there, or from far off a quarter of the way to the
   * tower's corner, and when it finds no path up to 10 cells off where it
   * stands.
   */
  const besiegeTower = (
    tower: Building,
    units: BattleEntity[],
    ours: BattleEntity[]
  ) => {
    const t = surveyTower(tower, units.map(cellOfUnit));
    const taken = new Set<string>();
    if (t.inPosition) {
      const there = ours.find((o) =>
        footprintCells(rules, o, cellOfUnit(o)).some(
          (c) => c.x === t.spot.x && c.y === t.spot.y
        )
      );
      if (!there) {
        moveAll(units, t.spot, taken);
        return;
      }
      for (const u of units) {
        u.target = there;
        u.path = undefined;
        u.strike = undefined;
        u.flee = undefined;
        u.forcedMove = false;
      }
      return;
    }
    const movers = units.filter(
      (u, i) => !u.path?.length && (i + frame) % TOWER_EVERY === 0
    );
    for (const u of movers) {
      const goal = t.close
        ? t.spot
        : muchCloser(cellOfUnit(u), t.corner, TOWER_CLOSER);
      if (!moveAll([u], goal, taken).length) continue;
      // The EXE rolls y first.
      const dy = roll(rand, 2 * TOWER_FALLBACK) - TOWER_FALLBACK;
      const dx = roll(rand, 2 * TOWER_FALLBACK) - TOWER_FALLBACK;
      const at = cellOfUnit(u);
      moveAll([u], { x: at.x + dx, y: at.y + dy }, taken);
    }
  };

  const choose = (world: World<BattleEntity>, opening: boolean) => {
    const all = [...world.with('position', 'unit')].filter(alive);
    const units = all.filter((u) => u.unit.side === 1);
    if (!units.length) return;
    const ourUnits = all.filter((u) => u.unit.side === 0);
    const ours = ourUnits.map((u) => ({
      type: u.unit.type,
      cell: cellOfUnit(u),
    }));
    const defenders = ours.map((d) => d.cell);
    if (hunting) return hunt(units, defenders);
    if (castle === undefined || !isManned(opts.buildings[castle], defenders)) {
      tries++;
      castle =
        tries > CASTLE_TRIES
          ? undefined
          : chooseCastle(opts.buildings, units.map(cellOfUnit), defenders);
      inside = false;
      if (opening) {
        // FUN_0040e820 asks FUN_00407920 for the same castle once more, which
        // spends another try, and picks the way in from where the units end up.
        tries++;
        const nearest = huntGoal(units.map(cellOfUnit), defenders, 0)?.target;
        if (nearest !== undefined) {
          const b = castle === undefined ? undefined : opts.buildings[castle];
          openSiege(
            units,
            ourUnits,
            b && { ...b, ...sizeOf(b) },
            defenders[nearest],
            { rules, passable, doorway }
          );
        }
      }
      if (castle === undefined) {
        // FUN_0044af60 asks FUN_00407920 again until it gives up, and hunts
        // from then on. The hunt's first orders come at the next choice, as
        // FUN_00407aa0 waits for the same counter as the choices.
        hunting = true;
        return;
      }
      method = chooseMethod(
        opts.buildings[castle],
        units.map(cellOfUnit),
        rand
      );
    }
    const b = opts.buildings[castle];
    if (b.kind === TOWER) return besiegeTower(b, units, ourUnits);
    if (b.kind !== FORTIFICATION && b.kind !== STRONGHOLD) {
      // FUN_0044af60 has no siege for any other kind: it asks for a castle
      // again, which spends one of its tries.
      castle = undefined;
      return;
    }
    const survey = surveyCastle({
      castle: b,
      castleIndex: castle,
      inside,
      method,
      defenders: ours,
      attackers: units.map((u) => ({ type: u.unit.type, cell: cellOfUnit(u) })),
      gates: gates.list,
      passable,
      doorway,
      reach: opts.reach,
    });
    if (!survey) return marchOnNearestGate(units);
    if (survey.inside && !inside) opts.log?.("We're inside the outer walls");
    inside = survey.inside;
    const standing = (tx: number, ty: number) => {
      const s = opts.structures.state(tx, ty);
      return s === 0 || s === 1;
    };
    const choice = chooseSiege(method, survey, b, standing);
    for (const line of choice.says) opts.log?.(line);
    const taken = new Set<string>();
    let closer = false;
    for (const order of choice.orders) {
      let group = units.filter((u) => order.types.includes(u.unit.type));
      if ('steady' in order && order.steady) {
        group = group.filter((u) => !u.target);
      }
      if ('closer' in order && order.closer) {
        // The EXE passes over units walking (state 1), in state 8, and in
        // state 0xb with `+0x160` below 80. The remake models only walking.
        closer = true;
        group = group.filter(
          (u) =>
            !u.path?.length &&
            (everyone || (units.indexOf(u) + frame) % CLOSER_EVERY === 0)
        );
      }
      if ('moveEach' in order) {
        const n = order.moveEach.length;
        order.moveEach.forEach((spot, k) =>
          moveAll(
            group.filter((_, j) => j % n === k),
            spot,
            taken
          )
        );
        continue;
      }
      if ('toward' in order) {
        for (const u of group) {
          moveAll(
            [u],
            muchCloser(cellOfUnit(u), order.toward, order.factor),
            taken
          );
        }
        continue;
      }
      if ('move' in order) {
        moveAll(group, order.move, taken);
        continue;
      }
      for (const u of group) {
        const s = u.strike?.cell;
        if (s && s.x === order.strike.x && s.y === order.strike.y) continue;
        siege.order([u], order.strike);
      }
    }
    if (closer) everyone = false;
  };

  const tick = (world: World<BattleEntity>) => {
    const first = calls === 1;
    if (first) {
      for (const u of world.with('position', 'unit')) {
        if (u.unit.side === 1 && alive(u)) u.mind = 'berserk';
      }
    }
    if ((calls - 1) % 50 === 0) {
      frame = (frame + 1) % CHOICE_TURNS;
      calls = 2;
      choose(world, first && !!opts.opening);
    }
    calls++;
  };

  return (world: World<BattleEntity>, dt: number): void => {
    if (gates.owner !== 0) return;
    clock += dt;
    // The first tick is due at once: the EXE's AI runs before anything moves.
    if (calls === 1 && dt > 0) clock = Math.max(clock, BATTLE_TICK_SECONDS);
    // A little slack, so that steps of exactly one tick are not lost to rounding.
    while (clock >= BATTLE_TICK_SECONDS - 1e-9) {
      clock -= BATTLE_TICK_SECONDS;
      tick(world);
    }
  };
}
