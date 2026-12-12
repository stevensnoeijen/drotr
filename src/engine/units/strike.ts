import type { World } from 'miniplex';

import {
  canSearch,
  findPath,
  nearestReachable,
  type Passable,
  type Point,
  type SearchBudget,
} from '../grid/pathfinding';
import { alive, directionFor, type UnitEntity } from './entity';
import { cellCentre, cellOf, footprintCells, type UnitRules } from './rules';
import { misfire, missLanding, startAttack, type UnitEvent } from './systems';

/**
 * Attacks on structures: things on the map that are not units, such as a wall.
 * The engine walks a unit up and lands its shots; what a hit does to
 * the structure is up to the game, which reads it from the landing's
 * `UnitEvent.strike`.
 */
export interface StrikeRules {
  /** How far the unit reaches to hit a structure, in cells (see `cellsBetween`). */
  reach(e: UnitEntity): number;
  /** Damage of one hit on a structure. */
  damage(e: UnitEntity, rand: () => number): number;
}

/** Seconds before a unit that found no free spot looks for one again. */
const RETRY_SECONDS = 1;
/** How near (steps) to a taken spot a unit waits for its turn. */
const QUEUE_CELLS = 4;

/** Cells from the nearest one a unit standing on `at` covers to `cell`, along the longer axis (1 = next to it). */
export const cellsBetween = (
  rules: UnitRules,
  e: UnitEntity,
  at: Point,
  cell: Point
): number =>
  Math.min(
    ...footprintCells(rules, e, at).map((c) =>
      Math.max(Math.abs(c.x - cell.x), Math.abs(c.y - cell.y))
    )
  );

/** Where a unit can stand, given where one cell of it can: all cells it covers count. */
const standable =
  (rules: UnitRules, e: UnitEntity, passable: Passable): Passable =>
  (x, y) =>
    footprintCells(rules, e, { x, y }).every((c) => passable(c.x, c.y));

/** Whether the unit can walk to a spot from which it reaches `cell`, other units left aside. */
export const canReachStructure = (
  e: UnitEntity,
  cell: Point,
  rules: UnitRules,
  strike: StrikeRules,
  passable: Passable,
  doorway?: Passable
): boolean =>
  !!nearestReachable(
    standable(rules, e, passable),
    rules.gridSize,
    cellOf(rules, e.position!),
    (x, y) => cellsBetween(rules, e, { x, y }, cell) <= strike.reach(e),
    undefined,
    doorway
  );

/**
 * Units ordered at a structure (`strike`) walk to the spot the order gives
 * (`from`), or else to the nearest spot within reach of the cell they aim
 * at, and attack it from there whenever they have reloaded. Their accuracy is the chance to land on that cell; a miss lands
 * a little off (`missLanding`) and does its damage to what stands there.
 * Nothing gives cover. They go on until the order is taken from them, and
 * drop it only where no way leads to such a spot; while other units hold
 * every spot they queue for one.
 *
 * Runs before `movementSystem`, which walks the paths, and `combatSystem`,
 * which reloads the weapons and flies the shots.
 */
export function strikeSystem(
  world: World<UnitEntity>,
  dt: number,
  rules: UnitRules,
  strike: StrikeRules,
  passable: Passable,
  doorway?: Passable,
  budget?: SearchBudget,
  rand: () => number = Math.random,
  events?: UnitEvent[]
): void {
  for (const e of world.with('unit', 'position', 'stats', 'health')) {
    if (!e.strike || !alive(e)) continue;
    if (e.target || e.flee) {
      e.strike = undefined;
      continue;
    }
    const order = e.strike;
    const at = cellOf(rules, e.position);
    if (order.wait) order.wait = Math.max(0, order.wait - dt);
    if (e.path?.length || e.unit.moving) continue;
    const aim = cellCentre(rules, order.cell);
    const there = order.from
      ? at.x === order.from.x && at.y === order.from.y
      : cellsBetween(rules, e, at, order.cell) <= strike.reach(e);
    if (there) {
      e.unit.dir = directionFor(
        aim.x - e.position.x,
        aim.y - e.position.y,
        e.unit.dir
      );
      if (e.cooldown || misfire(e, rules, rand, events)) continue;
      const shot = startAttack(e, rules, events);
      const hits = rand() * 100 < (e.stats.accuracy || rules.defaultAccuracy);
      world.add({
        projectile: {
          from: { ...e.position },
          to: hits ? aim : missLanding(aim, rules, rand),
          t: 0,
          duration: rules.flightSeconds,
          damage: 0,
          strike: strike.damage(e, rand),
          by: e,
          kind: shot,
          dir: e.unit.dir,
        },
      });
    } else if (!order.wait && canSearch(budget)) {
      approach(e, order);
    }
  }

  /** Sends a unit to the nearest spot within reach, lets it queue for one, or drops its order if there is none. */
  function approach(e: UnitEntity, order: NonNullable<UnitEntity['strike']>) {
    const start = cellOf(rules, e.position!);
    const held = new Set<number>();
    for (const o of world.with('position', 'unit')) {
      if (o === e || !alive(o)) continue;
      for (const c of footprintCells(rules, o, cellOf(rules, o.position))) {
        held.add(c.x * rules.gridSize + c.y);
      }
    }
    const ground = standable(rules, e, passable);
    const free = standable(
      rules,
      e,
      (x, y) => passable(x, y) && !held.has(x * rules.gridSize + y)
    );
    const spot = (walkable: Passable, maxNodes?: number) =>
      nearestReachable(
        walkable,
        rules.gridSize,
        start,
        (x, y) =>
          cellsBetween(rules, e, { x, y }, order.cell) <= strike.reach(e),
        maxNodes,
        doorway,
        budget
      );
    const pathTo = (walkable: Passable, goal: Point) =>
      findPath(
        walkable,
        rules.gridSize,
        start,
        goal,
        undefined,
        doorway,
        budget
      ) ?? undefined;
    // The spot it was given, while it is free and a way leads there; else
    // it makes do with the nearest one, as if it had been given none.
    const from = order.from;
    if (from) {
      const path = free(from.x, from.y) ? pathTo(free, from) : undefined;
      if (path) {
        e.path = path;
        return;
      }
      order.from = undefined;
    }
    const open = spot(free, rules.chaseNodes);
    if (open) {
      e.path = pathTo(free, open);
      return;
    }
    // Far off, or every spot is taken: walk up, and look again from there.
    const any = spot(ground);
    if (!any) {
      e.strike = undefined;
      return;
    }
    order.wait = RETRY_SECONDS;
    const path = pathTo(ground, any);
    if (path && path.length > QUEUE_CELLS) e.path = path;
  }
}
