import type { Building } from '../data/gamedata';
import {
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_GRID,
  GATE_SITES,
  TILE_GRID,
} from './map';

/** One tile of a building in one state: its art and the flags of its 2x2 cells. */
export interface StructureLook {
  /** Tile index, or undefined where BUILDING.MAP leaves the tile blank. */
  tile?: number;
  /** Cell flags, by `(x & 1) + 2 * (y & 1)`. */
  cells: readonly number[];
}

/** A wall, tower or gate tile on the county map: something that can be hit. */
export interface StructureTile {
  x: number;
  y: number;
  /** Intact, damaged and destroyed: the three variants of BUILDING.MAP. */
  looks: readonly [StructureLook, StructureLook, StructureLook];
}

/**
 * The tiles of a building that have hit points (FUN_0040f8a0): those whose
 * intact cells hold a wall (0x40000 in any of them) or whose first cell is
 * the inside of a tower (0x100000), and the wall over a gate. The open
 * ground of a courtyard has none, nor have the houses on it (cells
 * 0x800000), which BUILDING.MAP's damaged variant draws with their roofs on.
 * Bridges cannot be hit at all: only other kinds enter the EXE's map of
 * buildings (FUN_00412110).
 */
export function structureTiles(
  buildingMap: ArrayBuffer,
  b: Building
): StructureTile[] {
  if (b.kind === 0) return [];
  const v = new DataView(buildingMap);
  const layer = TILE_GRID * TILE_GRID;
  const tile = (variant: number, x: number, y: number) =>
    v.getUint32((variant * layer + x * TILE_GRID + y) * 4, true);
  const cells = (variant: number, x: number, y: number) =>
    [0, 1, 2, 3].map((d) =>
      v.getUint32(
        0x30000 +
          (variant * CELL_GRID * CELL_GRID +
            (2 * x + (d & 1)) * CELL_GRID +
            2 * y +
            (d >> 1)) *
            4,
        true
      )
    );
  // The last tile of the sheet is empty in every variant.
  const look = (variant: number, x: number, y: number): StructureLook => {
    const index = tile(variant, x, y);
    const blank = index === tile(variant, TILE_GRID - 1, TILE_GRID - 1);
    return {
      ...(blank ? {} : { tile: index }),
      cells: cells(variant, x, y),
    };
  };
  const [x0, y0, x1, y1] = b.src;
  const sites = GATE_SITES[b.kind]?.[b.style] ?? [];
  const out: StructureTile[] = [];
  for (let x = x0; x < x1; x++) {
    for (let y = y0; y < y1; y++) {
      const c = cells(0, x, y);
      const solid =
        c.some((f) => f & CELL_BLOCKED) || (c[0] & CELL_ELEVATED) !== 0;
      const overGate = sites.some(
        (s) => y - y0 === s.y && x - x0 >= s.x && x - x0 < s.x + 3
      );
      const tx = b.x + x - x0;
      const ty = b.y + y - y0;
      if ((!solid && !overGate) || tx >= TILE_GRID || ty >= TILE_GRID) continue;
      out.push({
        x: tx,
        y: ty,
        looks: [look(0, x, y), look(1, x, y), look(2, x, y)],
      });
    }
  }
  return out;
}
