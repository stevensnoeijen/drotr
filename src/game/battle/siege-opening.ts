import type { Passable, Point } from '~/engine/grid/pathfinding';
import {
  cellCentre,
  cellOf,
  footprintCells,
  type UnitRules,
} from '~/engine/units/rules';

import type { Building } from '../data/gamedata';
import { CELL_GRID } from '../formats/map';
import type { BattleEntity } from './entity';
import { orderPath } from './orders';
import { firstInSquares } from './start-spots';

/** The castle a siege opens at: its corner and its size by the EXE's table (0x48e960, 0x48e978), in tiles. */
export type OpeningCastle = Pick<Building, 'kind' | 'x' | 'y'> & {
  w: number;
  h: number;
};

/** The leader stops when it is less than this many cells from a corner of the castle (FUN_0040e820, `< 0x14`). */
export const OPENING_CELLS = 20;

/** Distance in cells along the longer axis (FUN_00454ed0). */
const cells = (a: Point, b: Point) =>
  Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * Where the leader heads for, in cells: the first of these a path leads to
 * (FUN_0040e820). Just outside the castle's top left corner, else just below
 * its bottom left one. At a building of kind 0 there is only one. With no
 * castle left it is our unit nearest the attackers' mean, but the EXE passes
 * that unit's x for both x and y; copied as it is.
 */
export function openingGoals(
  castle: OpeningCastle | undefined,
  nearest: Point
): Point[] {
  if (!castle) return [{ x: nearest.x, y: nearest.x }];
  const x = 2 * castle.x;
  const y = 2 * castle.y;
  if (castle.kind === 0) return [{ x: x - 5, y: y - 5 }];
  return [
    { x: x - 2, y: y - 2 },
    { x, y: y + 2 * castle.h + 2 },
  ];
}

/**
 * The cell on the leader's path the attackers gather round (FUN_0040e820):
 * the first within 20 cells of one of the castle's four corners. At a
 * building of kind 0, or with no castle, there are no corners and it is the
 * end of the path. Without a path it is where the leader stands.
 */
export function openingSpot(
  start: Point,
  path: readonly Point[],
  castle: OpeningCastle | undefined
): Point {
  const end = path.at(-1) ?? start;
  if (!castle || castle.kind === 0) return end;
  const xs = [2 * castle.x, 2 * (castle.x + castle.w)];
  const ys = [2 * castle.y, 2 * (castle.y + castle.h)];
  const corners = xs.flatMap((x) => ys.map((y) => ({ x, y })));
  return (
    path.find((p) => corners.some((c) => cells(p, c) < OPENING_CELLS)) ?? end
  );
}

export interface OpeningEnv {
  rules: UnitRules;
  passable: Passable;
  doorway?: Passable;
}

/**
 * The opening of a Sultan attack (FUN_0040e820), on the siege AI's first
 * frame: the first attacker's way to the castle is planned, and the whole
 * army is put down at once where that way comes near it, instead of walking
 * there from the border. One by one, in order, each unit gives up its cells
 * and takes the first free ones in growing squares round that spot. The
 * outermost cells of the map are never used. `nearest` is our unit nearest
 * the attackers' mean cell.
 */
export function openSiege(
  attackers: readonly BattleEntity[],
  ours: readonly BattleEntity[],
  castle: OpeningCastle | undefined,
  nearest: Point,
  { rules, passable, doorway }: OpeningEnv
): void {
  const leader = attackers[0];
  const start = cellOf(rules, leader.position!);
  let path: Point[] = [];
  for (const goal of openingGoals(castle, nearest)) {
    const onMap = { x: Math.max(0, goal.x), y: Math.max(0, goal.y) };
    path = orderPath(leader, onMap, { passable, doorway }) ?? [];
    if (path.length) break;
  }
  const spot = openingSpot(start, path, castle);

  const key = (c: Point) => c.x * CELL_GRID + c.y;
  const covered = (u: BattleEntity) =>
    footprintCells(rules, u, cellOf(rules, u.position!));
  const occupied = new Set([...attackers, ...ours].flatMap(covered).map(key));
  for (const u of attackers) {
    for (const c of covered(u)) occupied.delete(key(c));
    const at = firstInSquares(spot, 1, CELL_GRID - 1, (x, y) =>
      footprintCells(rules, u, { x, y }).every(
        (c) => passable(c.x, c.y) && !occupied.has(key(c))
      )
    );
    if (at) {
      u.position = cellCentre(rules, at);
      u.path = undefined;
      u.target = undefined;
      u.strike = undefined;
      u.flee = undefined;
    }
    for (const c of covered(u)) occupied.add(key(c));
  }
}
