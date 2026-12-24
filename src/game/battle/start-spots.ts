import { flagsAt } from '~/engine/grid/cell-grid';
import type { Point } from '~/engine/grid/pathfinding';

import {
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_GRID,
  type CountyMap,
} from '../formats/map';
import type { Placement } from './garrison';
import { footprint } from './unit-rules';

/** How many growing squares the searches try before they give up (FUN_0044aa90, FUN_0044abc0). */
const SEARCH_SQUARES = 255;

/**
 * The EXE's last check of every unit before a battle runs (FUN_0044a4e0),
 * in the order the units were placed. A one-cell unit stays unless its cell
 * is blocked or another unit has it; it may start on a tower. A 2x2 unit
 * (knight, juggernaut, catapult, cannon) stays only when its four cells are
 * its own and none is blocked or inside a building (cell flag 0x100000: a
 * tower inside or the walk along a castle wall). A unit that may not stay
 * moves to the first free spot of the search below.
 *
 * Where two units were placed on the same cell, the one placed later holds
 * it and the earlier one moves (inferred: the EXE marks a unit's cells as it
 * places it, over any unit already there).
 */
export function settleStartSpots(
  map: CountyMap,
  placements: readonly Placement[]
): Placement[] {
  const out = placements.map((p) => ({ ...p, cell: { ...p.cell } }));
  /** The unit holding each cell, by index into `out`. */
  const holder = new Map<number, number>();
  const key = (x: number, y: number) => x * CELL_GRID + y;
  const cellsOf = (p: Placement) => {
    const n = footprint(p.kind);
    const cells: Point[] = [];
    for (let dx = 0; dx < n; dx++) {
      for (let dy = 0; dy < n; dy++) {
        cells.push({ x: p.cell.x + dx, y: p.cell.y + dy });
      }
    }
    return cells;
  };
  out.forEach((p, i) => {
    for (const c of cellsOf(p)) holder.set(key(c.x, c.y), i);
  });
  /** Free as FUN_0044aa90 tests it (`& 0x4ffff == 0`): not blocked, no unit on it (the one looking included). */
  const free = (x: number, y: number) =>
    (flagsAt(map, x, y) & CELL_BLOCKED) === 0 && !holder.has(key(x, y));
  const elevated = (x: number, y: number) =>
    (flagsAt(map, x, y) & CELL_ELEVATED) !== 0;

  out.forEach((p, i) => {
    const big = footprint(p.kind) === 2;
    // The EXE clamps the unit's cell into the grid first.
    const last = CELL_GRID - (big ? 2 : 1);
    const x = Math.min(last, Math.max(0, p.cell.x));
    const y = Math.min(last, Math.max(0, p.cell.y));
    const cells = big
      ? [
          { x, y },
          { x: x + 1, y },
          { x, y: y + 1 },
          { x: x + 1, y: y + 1 },
        ]
      : [{ x, y }];
    const stays = cells.every(
      (c) =>
        holder.get(key(c.x, c.y)) === i &&
        (flagsAt(map, c.x, c.y) & CELL_BLOCKED) === 0 &&
        !(big && elevated(c.x, c.y))
    );
    if (stays) return;
    const spot = big ? bigSpot(x, y, free, elevated) : smallSpot(x, y, free);
    if (!spot) return;
    for (const c of cellsOf(p)) {
      if (holder.get(key(c.x, c.y)) === i) holder.delete(key(c.x, c.y));
    }
    p.cell = spot;
    for (const c of cellsOf(p)) holder.set(key(c.x, c.y), i);
  });
  return out;
}

/**
 * Squares of growing size `2k` from (x - k, y - k), x by x and down each
 * column, for the first cell that will do. Only cells from `from` to before
 * `to` on each axis are looked at.
 */
export function firstInSquares(
  { x, y }: Point,
  from: number,
  to: number,
  ok: (x: number, y: number) => boolean
): Point | null {
  const clamp = (v: number) => Math.min(to, Math.max(from, v));
  for (let k = 1; k <= SEARCH_SQUARES; k++) {
    for (let cx = clamp(x - k); cx < clamp(x + k); cx++) {
      for (let cy = clamp(y - k); cy < clamp(y + k); cy++) {
        if (ok(cx, cy)) return { x: cx, y: cy };
      }
    }
  }
  return null;
}

/** FUN_0044aa90: the first free cell in the squares. */
const smallSpot = (
  x: number,
  y: number,
  free: (x: number, y: number) => boolean
): Point | null => firstInSquares({ x, y }, 0, CELL_GRID, free);

/**
 * FUN_0044abc0: the same squares, clamped to 0..255, for the first top-left
 * cell whose 2x2 block is free and holds no cell inside a building.
 */
function bigSpot(
  x: number,
  y: number,
  free: (x: number, y: number) => boolean,
  elevated: (x: number, y: number) => boolean
): Point | null {
  const ok = (cx: number, cy: number) => free(cx, cy) && !elevated(cx, cy);
  return firstInSquares(
    { x, y },
    0,
    CELL_GRID - 1,
    (cx, cy) =>
      ok(cx, cy) && ok(cx, cy + 1) && ok(cx + 1, cy) && ok(cx + 1, cy + 1)
  );
}
