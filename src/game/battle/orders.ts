import { followPath } from '~/engine/grid/follow-path';
import { findPath, type Passable, type Point } from '~/engine/grid/pathfinding';

import { CELL_GRID, CELL_PX, type CountyMap } from '../formats/map';
import { freeCellNear } from './deploy';
import type { BattleEntity } from './entity';
import { canAttack } from './unit-rules';

/** Panel buttons (FUN_0045db60 hotkeys W A S G P F L M C N B; meanings from the help text at 0x46da7c..). */
export type Command =
  | 'walk'
  | 'attack'
  | 'stop'
  | 'guard'
  | 'patrol'
  | 'flee'
  | 'leave'
  | 'manoeuvre'
  | 'coward'
  | 'normal'
  | 'berserk';

/** Walk (default), Attack (fight on the way) or Patrol, chosen with the panel buttons for the next order. */
export type OrderMode = 'walk' | 'attack' | 'patrol';

/** The hotkey of each command. */
export const COMMAND_KEYS: Record<Command, string> = {
  walk: 'W',
  attack: 'A',
  stop: 'S',
  guard: 'G',
  patrol: 'P',
  flee: 'F',
  leave: 'L',
  manoeuvre: 'M',
  coward: 'C',
  normal: 'N',
  berserk: 'B',
};

/**
 * Applies a panel command to the selected units. Walk, Attack and Patrol
 * only pick the mode of the next order: the new mode is returned (else
 * undefined). Flee makes each unit run (`flee`), but a guard keeps its post
 * (FUN_0045c3b0). Leave is not an order to units: it gives up the battle.
 */
export function applyCommand(
  c: Exclude<Command, 'leave'>,
  selected: readonly BattleEntity[],
  flee: (u: BattleEntity) => void
): OrderMode | undefined {
  switch (c) {
    case 'walk':
    case 'attack':
    case 'patrol':
      return c;
    case 'stop':
      for (const u of selected) {
        u.flee = undefined;
        u.path = undefined;
        u.target = undefined;
        u.strike = undefined;
        u.forcedMove = false;
        u.attackMove = false;
        u.patrol = undefined;
        u.hold = false;
      }
      return undefined;
    case 'guard':
      for (const u of selected) {
        u.path = undefined;
        u.target = undefined;
        u.strike = undefined;
        u.forcedMove = false;
        u.patrol = undefined;
        u.hold = true;
      }
      return undefined;
    case 'flee':
      for (const u of selected) if (!u.hold) flee(u);
      return undefined;
    case 'coward':
    case 'normal':
    case 'berserk':
      for (const u of selected) u.mind = c;
      return undefined;
    case 'manoeuvre':
      return undefined; // multi-point manoeuvres are not reconstructed
  }
}

export interface OrderGround {
  map: CountyMap;
  passable: Passable;
  doorway?: Passable;
}

/**
 * A right-click order for the selected units: attack `enemy` if the click
 * was on one ("click on an enemy to attack"), else walk to `p` (world
 * pixels) in the given mode. With `formation` walking off (the EXE's
 * default), each unit goes to its own free cell near the click. With it on
 * (FUN_0044b430), the selected unit nearest to the click leads: it paths
 * there, and the others walk its path beside it and arrive in the shape they
 * set out in (`followPath`); if the leader finds no path, nobody moves.
 * Units without a path stay where they are, and units that cannot attack
 * `enemy` carry on with what they were doing.
 */
export function orderUnits(
  selected: readonly BattleEntity[],
  p: Point,
  enemy: BattleEntity | undefined,
  mode: OrderMode | null,
  ground: OrderGround,
  formation = false
): void {
  const goal = { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) };
  const pathTo = (from: Point, to: Point) =>
    findPath(ground.passable, CELL_GRID, from, to, undefined, ground.doorway);
  const walkers = selected.filter((u) => !enemy || canAttack(u, enemy));
  let paths: Map<BattleEntity, Point[] | null>;
  if (enemy) paths = new Map();
  else if (formation) {
    const led = followLeader(walkers, goal, ground, pathTo);
    if (!led) return;
    paths = led;
  } else {
    paths = new Map();
    const used = new Set<string>();
    for (const u of walkers) {
      const g = freeCellNear(ground.map, null, goal.x, goal.y, used) ?? goal;
      used.add(`${g.x},${g.y}`);
      paths.set(u, pathTo(cellOf(u), g));
    }
  }
  for (const u of walkers) {
    u.strike = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.flee = undefined;
    u.stuck = false;
    u.waiting = 0;
    if (enemy) {
      u.target = enemy;
      u.ordered = true;
      u.forcedMove = false;
      u.path = undefined;
      continue;
    }
    const from = cellOf(u);
    u.target = undefined;
    u.attackMove = mode === 'attack';
    u.path = paths.get(u) ?? undefined;
    u.forcedMove = !!u.path;
    if (u.path && mode === 'patrol') u.patrol = [from, u.path.at(-1) ?? from];
  }
}

const cellOf = (u: BattleEntity): Point => ({
  x: Math.floor(u.position!.x / CELL_PX),
  y: Math.floor(u.position!.y / CELL_PX),
});

/**
 * Formation walking (FUN_0044b430, English build): the leader is the unit
 * nearest to `goal` by Manhattan distance, the first one on a tie. It paths
 * to the goal; each of the others gets a copy of its path shifted by the
 * distance between them, so its destination is its own cell plus the
 * leader's way there. The EXE copies the leader's steps and has a follower
 * whose next step is blocked path to its destination on its own
 * (FUN_004580e0); `followPath` does that cut at the order. Null when the
 * leader finds no path: then the EXE gives nobody the order.
 */
function followLeader(
  units: readonly BattleEntity[],
  goal: Point,
  ground: OrderGround,
  pathTo: (from: Point, to: Point) => Point[] | null
): Map<BattleEntity, Point[] | null> | null {
  let leader: BattleEntity | undefined;
  let best = Infinity;
  for (const u of units) {
    const c = cellOf(u);
    const d = Math.abs(c.x - goal.x) + Math.abs(c.y - goal.y);
    if (d < best) {
      best = d;
      leader = u;
    }
  }
  if (!leader) return null;
  const start = cellOf(leader);
  const g = freeCellNear(ground.map, null, goal.x, goal.y, new Set()) ?? goal;
  const path = pathTo(start, g);
  if (!path) return null;
  const paths = new Map<BattleEntity, Point[] | null>([[leader, path]]);
  for (const u of units) {
    if (u === leader) continue;
    paths.set(
      u,
      followPath(cellOf(u), start, path, ground.passable, CELL_GRID, pathTo)
    );
  }
  return paths;
}

/** Sends a unit running to the free cell nearest to `goal`, whatever it was doing. */
export function runTo(u: BattleEntity, goal: Point, ground: OrderGround): void {
  const g = freeCellNear(ground.map, null, goal.x, goal.y, new Set()) ?? goal;
  const from = {
    x: Math.floor(u.position!.x / CELL_PX),
    y: Math.floor(u.position!.y / CELL_PX),
  };
  u.target = undefined;
  u.flee = undefined;
  u.patrol = undefined;
  u.stuck = false;
  u.waiting = 0;
  u.attackMove = false;
  u.path =
    findPath(ground.passable, CELL_GRID, from, g, undefined, ground.doorway) ??
    undefined;
  u.forcedMove = !!u.path;
}
