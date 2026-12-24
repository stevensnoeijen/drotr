import { findPath, type Passable, type Point } from '~/engine/grid/pathfinding';
import { walkBack } from '~/engine/grid/walk-back';

import { CELL_GRID, CELL_PX, type CountyMap } from '../formats/map';
import { freeCellNear } from './deploy';
import type { BattleEntity } from './entity';
import { canAttack, footprint } from './unit-rules';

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

/** Walk (default), Attack (fight on the way), Patrol or Manoeuvre (add a route point), chosen with the panel buttons for the next order. */
export type OrderMode = 'walk' | 'attack' | 'patrol' | 'manoeuvre';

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
    case 'manoeuvre':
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
        u.route = undefined;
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
        u.route = undefined;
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
 * default), every unit walks to the clicked cell on a path of its own
 * (FUN_00459b80) and moves its goal when it finds the cell taken
 * (`takenGoal`). With it on (FUN_0044b430), and always for a patrol
 * (FUN_0044b180), the group follows one leader (`followLeader`); if the
 * leader finds no path, nobody moves. A unit without a path stays where it
 * is, and units that cannot attack `enemy` carry on with what they were
 * doing.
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
  const walkers = selected.filter((u) => !enemy || canAttack(u, enemy));
  const paths: ReadonlyMap<BattleEntity, Point[] | null> = enemy
    ? new Map(walkers.map((u) => [u, null]))
    : formation || mode === 'patrol'
      ? followLeader(walkers, goal, ground)
      : new Map(walkers.map((u) => [u, orderPath(u, goal, ground)]));
  for (const [u, path] of paths) {
    u.strike = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.route = undefined;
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
    u.path = path?.length ? path : undefined;
    u.forcedMove = !!u.path;
    if (u.path && mode === 'patrol') u.patrol = [from, u.path.at(-1) ?? from];
  }
}

const cellOf = (u: BattleEntity): Point => ({
  x: Math.floor(u.position!.x / CELL_PX),
  y: Math.floor(u.position!.y / CELL_PX),
});

/**
 * The path of a unit to `goal` round the terrain only, whoever stands in the
 * way (FUN_004593f0). A goal the unit cannot stand on, with any of its four
 * cells for a 2x2 unit, comes back towards it cell by cell until it can.
 * Empty when that ends where the unit stands, null when there is no path.
 */
export function orderPath(
  u: BattleEntity,
  goal: Point,
  { passable, doorway }: Omit<OrderGround, 'map'>
): Point[] | null {
  const n = footprint(u.unit!.type);
  const last = CELL_GRID - n;
  const fits = (x: number, y: number) => {
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        if (!passable(x + dx, y + dy)) return false;
      }
    }
    return true;
  };
  const from = cellOf(u);
  const to = walkBack(
    from,
    { x: Math.min(last, goal.x), y: Math.min(last, goal.y) },
    (c) => fits(c.x, c.y)
  );
  return to ? findPath(fits, CELL_GRID, from, to, undefined, doorway) : [];
}

/**
 * Formation walking (FUN_0044b430, English build): the leader is the unit
 * nearest to `goal` by Manhattan distance, the first one on a tie. It paths
 * to the goal; each of the others gets a copy of its steps, so its path is
 * the leader's shifted by the distance between them and the group arrives in
 * the shape it set out in. The copy is not checked against the ground: a
 * follower finds its own way to its place when it reaches a cell it cannot
 * enter (FUN_004580e0, `movementSystem`). With no path for the leader nobody
 * gets the order; with the leader there already it stops and the others carry
 * on with what they were doing.
 */
function followLeader(
  units: readonly BattleEntity[],
  goal: Point,
  ground: OrderGround
): Map<BattleEntity, Point[] | null> {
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
  const path = leader && orderPath(leader, goal, ground);
  if (!leader || !path) return new Map();
  if (!path.length) return new Map([[leader, path]]);
  const start = cellOf(leader);
  return new Map(
    units.map((u) => {
      const c = cellOf(u);
      const [dx, dy] = [c.x - start.x, c.y - start.y];
      return [u, path.map((s) => ({ x: s.x + dx, y: s.y + dy }))];
    })
  );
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
  u.route = undefined;
  u.attackMove = false;
  u.path =
    findPath(ground.passable, CELL_GRID, from, g, undefined, ground.doorway) ??
    undefined;
  u.forcedMove = !!u.path;
}

/** A route takes 1 to 18 points (FUN_0045c2a0: the 19th click starts it with 18). */
export const MAX_ROUTE_POINTS = 18;

/**
 * Sets the units off on a manoeuvre route (FUN_0045c330): each walks an
 * ordinary path to the first point (cells), then to the others in turn
 * (`route`, walked by the movement system). Units without a path to the
 * first point stay where they are.
 */
export function startRoute(
  units: readonly BattleEntity[],
  points: readonly Point[],
  ground: OrderGround
): void {
  const [first, ...rest] = points;
  if (!first) return;
  for (const u of units) {
    const path = findPath(
      ground.passable,
      CELL_GRID,
      cellOf(u),
      first,
      undefined,
      ground.doorway
    );
    if (!path) continue;
    u.target = undefined;
    u.strike = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.flee = undefined;
    u.attackMove = false;
    u.stuck = false;
    u.waiting = 0;
    u.path = path;
    u.forcedMove = true;
    u.route = rest.map((c) => ({ ...c }));
  }
}

/**
 * A Shift + right-click: queues the order after what each selected unit is
 * already doing, attack `enemy` if the click was on one, else walk to `p`
 * (world pixels). A unit with nothing to do (or only patrolling or
 * guarding) takes the order at once, as with a plain right-click. Not in the
 * original, which only chains moves with Manoeuvre.
 */
export function queueOrder(
  selected: readonly BattleEntity[],
  p: Point,
  enemy: BattleEntity | undefined,
  ground: OrderGround
): void {
  const goal = { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) };
  for (const u of selected) {
    if (enemy && !canAttack(u, enemy)) continue;
    const busy =
      !u.patrol && !u.hold && (!!u.path?.length || !!u.target || !!u.strike);
    if (!busy) {
      orderUnits([u], p, enemy, null, ground);
      continue;
    }
    if ((u.route?.length ?? 0) >= MAX_ROUTE_POINTS) continue;
    (u.route ??= []).push(enemy ? { ...goal, target: enemy } : goal);
  }
}
