import type { Point } from '~/engine/grid/pathfinding';

import type { Building, GameData } from '../data/gamedata';
import { isBlocked, type CountyMap } from '../formats/map';

/**
 * Cell where an army arriving from `from` enters `county`: the EXE's entry
 * table (FUN_00424e61, stored [row, col]). A slot the table never writes
 * reads as 0, so Giurgiu from Ostrov, the one pair with a council arrow but
 * no entry, comes in at cell (0, 0), the top-left corner (FUN_004415b1,
 * FUN_00441969); the army is then placed on the nearest free cells.
 */
export function entryCell(gd: GameData, county: number, from: number): Point {
  const e = gd.counties[county].entries[String(from)];
  return { x: e?.[1] ?? 0, y: e?.[0] ?? 0 };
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
