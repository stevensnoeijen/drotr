import type { Point } from '~/engine/grid/pathfinding';

import type { Building, GameData } from '../data/gamedata';
import { CELL_GRID, isBlocked, type CountyMap } from '../formats/map';

/**
 * Cell where an army arriving from `from` enters `county`: the EXE's entry
 * table (FUN_00424e61, stored [row, col]). The table has no entry for two
 * pairs (Braila from Giurgiu, Giurgiu from Ostrov); for those the army comes
 * in at the map edge that faces the neighbour on the council map (design
 * choice).
 */
export function entryCell(gd: GameData, county: number, from: number): Point {
  const e = gd.counties[county].entries[String(from)];
  if (e && e[0] !== null && e[1] !== null) return { x: e[1], y: e[0] };
  const centre = (i: number) => {
    const p = gd.counties[i].piece;
    return { x: p.dx + p.w / 2, y: p.dy + p.h / 2 };
  };
  const a = centre(county);
  const b = centre(from);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = 127 / Math.max(Math.abs(dx), Math.abs(dy), 1e-6);
  const clamp = (v: number) => Math.round(Math.min(254, Math.max(1, v)));
  return { x: clamp(128 + dx * t), y: clamp(128 + dy * t) };
}

/** A point `n` of the way from `c` towards the map centre. */
export const inward = (c: Point, n: number): Point => ({
  x: Math.round(c.x + (128 - c.x) * n),
  y: Math.round(c.y + (128 - c.y) * n),
});

/**
 * Defenders hold the stronghold or fortification courtyard (kind 2/3) when
 * the county has one, else the middle ground.
 */
export function defendPoint(buildings: Building[], entry: Point): Point {
  const keep =
    buildings.find((b) => b.kind === 2) ?? buildings.find((b) => b.kind === 3);
  return keep
    ? {
        x: (keep.x + (keep.src[2] - keep.src[0]) / 2) * 2,
        y: (keep.y + (keep.src[3] - keep.src[1]) / 2) * 2,
      }
    : inward(entry, 0.45);
}

/**
 * Nearest free spot for a `size` x `size` unit around (cx, cy) (square
 * spiral, up to 23 cells out): not blocked, on `open` ground if given, and
 * not `taken` (keys "x,y").
 */
export function freeCellNear(
  map: CountyMap,
  open: ((x: number, y: number) => boolean) | null,
  cx: number,
  cy: number,
  taken: Set<string>,
  size = 1
): Point | null {
  for (let r = 0; r < 24; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        let ok = true;
        for (let a = 0; a < size && ok; a++) {
          for (let b = 0; b < size && ok; b++) {
            ok =
              !isBlocked(map, x + a, y + b) &&
              (!open || open(x + a, y + b)) &&
              !taken.has(`${x + a},${y + b}`);
          }
        }
        if (ok) return { x, y };
      }
    }
  }
  return null;
}

/** Where units leave the field: the nearest map edge to cell `c`. */
export function nearestEdge(c: Point): Point {
  const d = [c.x, CELL_GRID - 1 - c.x, c.y, CELL_GRID - 1 - c.y];
  const m = Math.min(...d);
  if (m === d[0]) return { x: 0, y: c.y };
  if (m === d[1]) return { x: CELL_GRID - 1, y: c.y };
  if (m === d[2]) return { x: c.x, y: 0 };
  return { x: c.x, y: CELL_GRID - 1 };
}
