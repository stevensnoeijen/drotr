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
 * pixels) in the given mode: in a square formation, two cells apart, or,
 * with `formation` off, each to the nearest free cell around it, which is
 * quicker to order but slow for a large troop to sort out on arrival.
 * Units without a path there stay where they are, and units that cannot
 * attack `enemy` carry on with what they were doing.
 */
export function orderUnits(
  selected: readonly BattleEntity[],
  p: Point,
  enemy: BattleEntity | undefined,
  mode: OrderMode | null,
  ground: OrderGround,
  formation = true
): void {
  const goal = { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) };
  const w = Math.ceil(Math.sqrt(selected.length));
  const used = new Set<string>();
  selected.forEach((u, i) => {
    if (enemy && !canAttack(u, enemy)) return;
    u.strike = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.flee = undefined;
    if (enemy) {
      u.target = enemy;
      u.ordered = true;
      u.forcedMove = false;
      u.path = undefined;
      return;
    }
    const want = formation
      ? {
          x: goal.x + ((i % w) - Math.floor(w / 2)) * 2,
          y: goal.y + (Math.floor(i / w) - Math.floor(w / 2)) * 2,
        }
      : goal;
    const g = freeCellNear(ground.map, null, want.x, want.y, used) ?? goal;
    used.add(`${g.x},${g.y}`);
    u.target = undefined;
    u.forcedMove = true;
    u.attackMove = mode === 'attack';
    const from = {
      x: Math.floor(u.position!.x / CELL_PX),
      y: Math.floor(u.position!.y / CELL_PX),
    };
    u.path =
      findPath(
        ground.passable,
        CELL_GRID,
        from,
        g,
        undefined,
        ground.doorway
      ) ?? undefined;
    if (!u.path) u.forcedMove = false;
    else if (mode === 'patrol') u.patrol = [from, g];
  });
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
  u.attackMove = false;
  u.path =
    findPath(ground.passable, CELL_GRID, from, g, undefined, ground.doorway) ??
    undefined;
  u.forcedMove = !!u.path;
}
