import { createCellGrid, inGrid, type CellGrid } from '~/engine/grid/cell-grid';

import type { Building } from '../data/gamedata';
import { housesOf } from './houses';

/** County .MAP layout recovered from DRACULA.EXE (FUN_0044a1e0); see docs/EXE_FORMATS.md. */
export const TILE_GRID = 128;
export const TILE_PX = 40;
export const CELL_GRID = 256;
export const CELL_PX = 20;
export const MAP_BYTES = 0x50000;
/**
 * Cell bit of a static obstacle. A cell is walkable when `(cell & 0x4ffff) == 0`
 * (FUN_004222f0, FUN_0044aa90): 0x40000 terrain and walls plus a 16-bit unit
 * occupancy that is always zero in the files.
 */
export const CELL_BLOCKED = 0x40000;
/** Wall cells carry 0x80000 as well (walls are 0xc0000); 0x80000 alone is a tower doorway. */
export const CELL_WALL = 0x80000;
/** Inside a building (a tower top or wall walk): units there spot enemies (FUN_00456df0) and lift the fog (FUN_004571c0) further, and crossbowmen there shoot further (FUN_0045a520). */
export const CELL_ELEVATED = 0x100000;
/**
 * The template value of a house wall in BUILDING.MAP. FUN_00411e90 turns
 * exactly this value into a blocked cell that stops shots (it writes
 * 0x1040000, `CELL_BLOCKED | CELL_STOPS_SHOT`) when it places a house;
 * `applyBuildings` does the same. Such a wall has no `CELL_WALL`, so it
 * gives no cover to shooters, as in the EXE: a shot over it is not fired.
 */
export const CELL_HOUSE_WALL = 0x800000;

/**
 * A county map: 128x128 tiles of 40 px and the 256x256 grid of 20 px cells
 * with their flags, both column-major. Checked: blocked-ness follows the tile
 * 99% of the time in that order, ~75% transposed, and FUN_004222f0 indexes
 * `x * 0x100 + y`.
 */
export interface CountyMap extends CellGrid {
  /** Tile index per tile: tiles[x * 128 + y] (FUN_0044fe00). */
  tiles: Uint32Array;
}

/** Reads a .MAP: 0x10000 bytes of u32 tiles, then 0x40000 bytes of u32 cell flags (two ReadFile calls in FUN_0044a1e0). */
export function decodeMap(buf: ArrayBuffer): CountyMap {
  if (buf.byteLength < MAP_BYTES) {
    throw new Error(`map too short: ${buf.byteLength}`);
  }
  const v = new DataView(buf);
  const tiles = new Uint32Array(TILE_GRID * TILE_GRID);
  for (let i = 0; i < tiles.length; i++) tiles[i] = v.getUint32(i * 4, true);
  const cells = new Uint32Array(CELL_GRID * CELL_GRID);
  for (let i = 0; i < cells.length; i++) {
    cells[i] = v.getUint32(0x10000 + i * 4, true);
  }
  return { ...createCellGrid(CELL_GRID, cells), tiles };
}

export const tileAt = (m: CountyMap, x: number, y: number) =>
  m.tiles[x * TILE_GRID + y];

/** Blocked by terrain or a wall; everything outside the map is blocked. */
export const isBlocked = (m: CountyMap, cx: number, cy: number) =>
  !inGrid(m, cx, cy) || (m.cells[cx * CELL_GRID + cy] & CELL_BLOCKED) !== 0;

/**
 * Source position of a tile in BATTLE.ART: 16 tiles of 40 px per 640 px row,
 * as the EXE's tile RECT table (FUN_0044a410: 1632 entries, rows 0..101).
 */
export const tileSource = (index: number) => ({
  x: (index % 16) * TILE_PX,
  y: Math.floor(index / 16) * TILE_PX,
});

const N_VARIANT = TILE_GRID * TILE_GRID;
/** Cell flag meaning "not part of the building" (tested in FUN_00412110 before copying building cells). */
export const CELL_OUTSIDE = 0x1000000;
/**
 * The same bit on the battle grid stops shots (FUN_0045a520, `test byte
 * [cell+3], 1` at 0x45a8dc): house walls carry it, and so do some cells of
 * the Braila, Cuerta, Fagaras, Giurgiu and Tirgo maps.
 */
export const CELL_STOPS_SHOT = CELL_OUTSIDE;

/** Reads a tile of BUILDING.MAP in one of its variants. */
export function buildingTile(buildingMap: ArrayBuffer) {
  const v = new DataView(buildingMap);
  return (variant: number, x: number, y: number) =>
    v.getUint32((variant * N_VARIANT + x * TILE_GRID + y) * 4, true);
}

/**
 * Stamps buildings from BUILDING.MAP (FUN_0040f130: 3 tile layers 128x128
 * then 3 cell layers 256x256, both column-major) onto a county map. Variant
 * 0 = intact, 1 = damaged, 2 = ruined (FUN_00412110 picks by hit points).
 * The template rect is [x0,y0,x1,y1) in BUILDING.MAP tiles. Background tiles
 * connected to the template's edge are left out so only the castle itself is
 * copied (the original keeps a per-tile mask that was not recovered).
 * Variant 1 shows the houses with their roofs on; those are drawn apart (see
 * battle/roofs.ts), so a damaged castle gets the inside of variant 0 there,
 * tiles and cells alike: variant 1 marks the whole closed house as wall, with
 * no way in. House walls (`CELL_HOUSE_WALL`) become blocked cells that
 * stop shots.
 */
export function applyBuildings(
  map: CountyMap,
  buildingMap: ArrayBuffer,
  list: Building[],
  variant = 0
): CountyMap {
  const v = new DataView(buildingMap);
  const tileOf = buildingTile(buildingMap);
  const tile = (x: number, y: number) => tileOf(variant, x, y);
  const cellOf = (from: number, cx: number, cy: number) =>
    v.getUint32(
      0x30000 + (from * CELL_GRID * CELL_GRID + cx * CELL_GRID + cy) * 4,
      true
    );
  const bg = tile(TILE_GRID - 1, TILE_GRID - 1);
  const tiles = map.tiles.slice();
  const cells = map.cells.slice();
  for (const b of list) {
    const [x0, y0, x1, y1] = b.src;
    const w = x1 - x0;
    const h = y1 - y0;
    const houses = variant === 1 ? housesOf(b) : [];
    const inHouse = (i: number, j: number) =>
      houses.some((r) => i >= r[0] && j >= r[1] && i < r[2] && j < r[3]);
    const outside = new Uint8Array(w * h);
    const stack: number[] = [];
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < h; j++) {
        const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
        if (edge && tile(x0 + i, y0 + j) === bg) {
          outside[i * h + j] = 1;
          stack.push(i * h + j);
        }
      }
    }
    while (stack.length) {
      const k = stack.pop()!;
      const i = Math.floor(k / h);
      const j = k % h;
      for (const [di, dj] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const a = i + di;
        const c = j + dj;
        if (
          a >= 0 &&
          c >= 0 &&
          a < w &&
          c < h &&
          !outside[a * h + c] &&
          tile(x0 + a, y0 + c) === bg
        ) {
          outside[a * h + c] = 1;
          stack.push(a * h + c);
        }
      }
    }
    for (let i = 0; i < w; i++) {
      for (let j = 0; j < h; j++) {
        const tx = b.x + i;
        const ty = b.y + j;
        if (tx >= TILE_GRID || ty >= TILE_GRID || outside[i * h + j]) continue;
        tiles[tx * TILE_GRID + ty] = inHouse(i, j)
          ? tileOf(0, x0 + i, y0 + j)
          : tile(x0 + i, y0 + j);
        const from = inHouse(i, j) ? 0 : variant;
        for (let d = 0; d < 4; d++) {
          const f = cellOf(
            from,
            2 * (x0 + i) + (d & 1),
            2 * (y0 + j) + (d >> 1)
          );
          // Keep all flags: 0x40000 blocked, walls are 0xc0000.
          if (!(f & CELL_OUTSIDE)) {
            cells[(2 * tx + (d & 1)) * CELL_GRID + 2 * ty + (d >> 1)] =
              f === CELL_HOUSE_WALL ? CELL_BLOCKED | CELL_STOPS_SHOT : f;
          }
        }
      }
    }
  }
  return { ...createCellGrid(map.size, cells), tiles };
}

/** A tile placed at a county tile position. */
export interface PlacedTile {
  x: number;
  y: number;
  index: number;
}

/** A castle gate: county cells that are wall while shut, and the tiles that show it broken (BUILDING.MAP variant 1). */
export interface Gate {
  building: number;
  cells: { x: number; y: number }[];
  tiles: PlacedTile[];
  /** The EXE's intact gate while shut, for a gate at one of its gate sites. */
  shutTiles?: PlacedTile[];
  /** The EXE's intact gate while open, its doors swung aside. */
  openTiles?: PlacedTile[];
}

/**
 * Where FUN_0040f130 puts a building's gates, by kind and style: the tile
 * (`+0x2740`, `+0x2744`) the gate block hangs from, relative to the
 * building's origin, and its floor (`+0x2748`, 0 grass, 1 stone). A castle
 * of style 2 or 5 has a second gate (`+0x274c`, `+0x2750`, floor `+0x2758`).
 */
export interface GateSite {
  x: number;
  y: number;
  floor: 0 | 1;
}

export const GATE_SITES: Record<number, Record<number, GateSite[]>> = {
  // Fortifications.
  2: {
    0: [{ x: 4, y: 8, floor: 0 }],
    1: [{ x: 5, y: 12, floor: 0 }],
    2: [{ x: 7, y: 16, floor: 0 }],
  },
  // Castles.
  3: {
    0: [{ x: 9, y: 18, floor: 0 }],
    1: [{ x: 14, y: 24, floor: 0 }],
    2: [
      { x: 19, y: 37, floor: 0 },
      { x: 19, y: 24, floor: 0 },
    ],
    3: [{ x: 13, y: 22, floor: 1 }],
    4: [{ x: 18, y: 28, floor: 1 }],
    5: [
      { x: 23, y: 41, floor: 1 },
      { x: 23, y: 28, floor: 0 },
    ],
  },
};

/** Top-left tile of an intact shut gate, grass floor; the stone floor's is 3 further. */
export const GATE_SHUT_TILE = 0x520;
/** Top-left tile of an intact open gate (its doors swung aside), grass floor. */
export const GATE_OPEN_TILE = 0x5a0;
/** Top-left tile of a gate with shut doors once damaged and once destroyed, grass floor; 3 more for stone. */
export const GATE_SHUT_BROKEN_TILES = [0x550, 0x580] as const;
/**
 * The same with open doors, per floor: grass, then stone. The EXE adds 3 for
 * stone here too, but that is plain rock in BATTLE.ART: the stone versions
 * lie 3 tiles before the grass ones.
 */
export const GATE_OPEN_BROKEN_TILES = [
  [0x62d, 0x64d],
  [0x62a, 0x64a],
] as const;

/**
 * The 3x2 tiles of an intact gate at `site` of a building at (bx, by), shut
 * or open, as FUN_0040f9c0 (first gate) and FUN_004101d0 (second) draw it:
 * three tiles across from the tile below the site, the tile under each 0x10
 * further on in BATTLE.ART.
 */
export function gateBlock(
  site: GateSite,
  bx: number,
  by: number,
  open: boolean
): PlacedTile[] {
  const first = (open ? GATE_OPEN_TILE : GATE_SHUT_TILE) + 3 * site.floor;
  const out: PlacedTile[] = [];
  for (let i = 0; i < 3; i++) {
    const x = bx + site.x + i;
    out.push({ x, y: by + site.y + 1, index: first + i });
    out.push({ x, y: by + site.y + 2, index: first + 0x10 + i });
  }
  return out;
}

/**
 * Gates are the small runs of wall cells (at most 4) that variant 0 (intact)
 * closes and variant 1 (damaged) leaves open; larger runs are battle damage,
 * not gates. The damaged towers of a stronghold have such small gaps too, so
 * a building the EXE has gate sites for only has gates there. The help text
 * says gates open on a click (own side) or with a juggernaut.
 */
export function findGates(buildingMap: ArrayBuffer, list: Building[]): Gate[] {
  const v = new DataView(buildingMap);
  const cell = (variant: number, cx: number, cy: number) =>
    v.getUint32(
      0x30000 + (variant * CELL_GRID * CELL_GRID + cx * CELL_GRID + cy) * 4,
      true
    );
  const tile = buildingTile(buildingMap);
  const gates: Gate[] = [];
  list.forEach((b, bi) => {
    const [x0, y0, x1, y1] = b.src;
    const key = (x: number, y: number) => `${x},${y}`;
    const open = new Set<string>();
    for (let x = 2 * x0; x < 2 * x1; x++) {
      for (let y = 2 * y0; y < 2 * y1; y++) {
        const c0 = cell(0, x, y);
        if (
          !(c0 & CELL_OUTSIDE) &&
          c0 & CELL_BLOCKED &&
          !(cell(1, x, y) & CELL_BLOCKED)
        ) {
          open.add(key(x, y));
        }
      }
    }
    const seen = new Set<string>();
    for (const k of open) {
      if (seen.has(k)) continue;
      const run: { x: number; y: number }[] = [];
      const stack = [k];
      seen.add(k);
      while (stack.length) {
        const [x, y] = stack.pop()!.split(',').map(Number);
        run.push({ x, y });
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const n = key(x + dx, y + dy);
          if (open.has(n) && !seen.has(n)) {
            seen.add(n);
            stack.push(n);
          }
        }
      }
      if (run.length > 4) continue;
      const tiles = new Map<string, PlacedTile>();
      for (const c of run) {
        const tx = c.x >> 1;
        const ty = c.y >> 1;
        tiles.set(key(tx, ty), {
          x: b.x + tx - x0,
          y: b.y + ty - y0,
          index: tile(1, tx, ty),
        });
      }
      // The EXE's gate whose block holds this run of cells, if any.
      const sites = GATE_SITES[b.kind]?.[b.style] ?? [];
      const site = sites.find((g) =>
        run.some((c) => {
          const dx = (c.x >> 1) - x0 - g.x;
          const dy = (c.y >> 1) - y0 - g.y;
          return dx >= 0 && dx < 3 && dy >= 1 && dy <= 2;
        })
      );
      // Not a gate: a bit of a stronghold's tower that crumbles away.
      if (sites.length && !site) continue;
      gates.push({
        building: bi,
        cells: run.map((c) => ({
          x: 2 * (b.x - x0) + c.x,
          y: 2 * (b.y - y0) + c.y,
        })),
        tiles: [...tiles.values()],
        ...(site && {
          shutTiles: gateBlock(site, b.x, b.y, false),
          openTiles: gateBlock(site, b.x, b.y, true),
        }),
      });
    }
  });
  return gates;
}
