import type { World } from 'miniplex';

import { findPath, type Passable, type Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';

import type { Army } from '../campaign/state';
import { CELL_GRID, CELL_PX } from '../formats/map';
import { nearestEdge } from './deploy';
import type { BattleEntity } from './entity';

/** How close (cells, Manhattan) to its exit a leaving unit must get to be off the field. */
const EXIT_REACH = 3;

export interface RetreatOptions {
  /** Attackers leave by the edge they came in by; defenders by the map edge nearest to them. */
  playerAttacks: boolean;
  /** The attackers' entry cell. */
  entry: Point;
  passable: Passable;
  doorway?: Passable;
}

/**
 * Flee and Leave: units ordered off the field walk to their exit and are
 * taken off the map alive when they reach it. They count as survivors.
 */
export interface Retreat {
  /** The cell a unit leaves the field by. */
  exitFor(e: BattleEntity): Point;
  /** Orders a unit off the field. */
  sendAway(u: BattleEntity): void;
  /** Takes units that reached their exit off the field; sends lost ones on again. */
  system(world: World<BattleEntity>): void;
  /** Units that left the field alive, per kind. */
  readonly left: Army;
}

const cellOfPx = (p: Point) => ({
  x: Math.floor(p.x / CELL_PX),
  y: Math.floor(p.y / CELL_PX),
});

export function createRetreat(opts: RetreatOptions): Retreat {
  const left: Army = {};
  const exitFor = (e: BattleEntity) =>
    opts.playerAttacks ? opts.entry : nearestEdge(cellOfPx(e.position!));
  const sendAway = (u: BattleEntity) => {
    u.leaving = true;
    u.target = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.path =
      findPath(
        opts.passable,
        CELL_GRID,
        cellOfPx(u.position!),
        exitFor(u),
        undefined,
        opts.doorway
      ) ?? undefined;
  };
  return {
    exitFor,
    sendAway,
    left,
    system(world) {
      for (const e of world.with('position', 'unit')) {
        if (!e.leaving || !alive(e)) continue;
        const ex = exitFor(e);
        const c = cellOfPx(e.position);
        if (Math.abs(c.x - ex.x) + Math.abs(c.y - ex.y) <= EXIT_REACH) {
          const k = e.kind!;
          left[k] = (left[k] ?? 0) + 1;
          world.remove(e);
        } else if (!e.path?.length) {
          sendAway(e);
        }
      }
    },
  };
}
