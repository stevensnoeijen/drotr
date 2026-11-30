/** County .MAP layout recovered from DRACULA.EXE (FUN_0044a1e0); see rea-trial/work/FORMATS.md. */
export const TILE_GRID = 128;
export const TILE_PX = 40;
export const CELL_GRID = 256;
export const CELL_PX = 20;
export const MAP_BYTES = 0x50000;
/** Cell bit marking a static obstacle (tested with mask 0x4ffff by the free-cell scans). */
export const CELL_BLOCKED = 0x40000;

export interface CountyMap {
  /** Tile index per tile, column-major: tiles[x * 128 + y]. */
  tiles: Uint32Array;
  /** Flags per 20px cell, column-major like the tiles: cells[x * 256 + y] (checked: blocked-ness follows the tile 99% of the time this way, ~75% transposed). */
  cells: Uint32Array;
}

export function decodeMap(buf: ArrayBuffer): CountyMap {
  if (buf.byteLength < MAP_BYTES) throw new Error(`map too short: ${buf.byteLength}`);
  const v = new DataView(buf);
  const tiles = new Uint32Array(TILE_GRID * TILE_GRID);
  for (let i = 0; i < tiles.length; i++) tiles[i] = v.getUint32(i * 4, true);
  const cells = new Uint32Array(CELL_GRID * CELL_GRID);
  for (let i = 0; i < cells.length; i++) cells[i] = v.getUint32(0x10000 + i * 4, true);
  return { tiles, cells };
}

export const tileAt = (m: CountyMap, x: number, y: number) => m.tiles[x * TILE_GRID + y];
export const isBlocked = (m: CountyMap, cx: number, cy: number) =>
  cx < 0 || cy < 0 || cx >= CELL_GRID || cy >= CELL_GRID || (m.cells[cx * CELL_GRID + cy] & CELL_BLOCKED) !== 0;
/** Source rect of a tile in BATTLE.ART (16 tiles per 640px row; inferred, visually verified). */
export const tileSource = (index: number) => ({ x: (index % 16) * TILE_PX, y: Math.floor(index / 16) * TILE_PX });

/** A building placement (FUN_00414790 -> FUN_0040f1b0): kind 0 small towers/walls, 1 towers, 2 stronghold, 3 fortification. */
export interface Building { county: number; kind: number; style: number; x: number; y: number; src: [number, number, number, number] }
const N_VARIANT = TILE_GRID * TILE_GRID;
/** Cell flag meaning "not part of the building" (tested in FUN_00412110 before copying building cells). */
export const CELL_OUTSIDE = 0x1000000;

/**
 * Stamp buildings from BUILDING.MAP (FUN_0040f130: 3 tile layers 128x128 then 3 cell layers 256x256, both column-major)
 * onto a county map. Variant 0 = intact, 1 = damaged, 2 = ruined (FUN_00412110 picks by hit points).
 * The template rect is [x0,y0,x1,y1) in BUILDING.MAP tiles. Background tiles connected to the template's edge are
 * left out so only the castle itself is copied (the original keeps a per-tile mask we did not recover).
 */
export function applyBuildings(map: CountyMap, buildingMap: ArrayBuffer, list: Building[], variant = 0): CountyMap {
  const v = new DataView(buildingMap);
  const tile = (x: number, y: number) => v.getUint32((variant * N_VARIANT + x * TILE_GRID + y) * 4, true);
  const cell = (cx: number, cy: number) => v.getUint32(0x30000 + (variant * CELL_GRID * CELL_GRID + cx * CELL_GRID + cy) * 4, true);
  const bg = tile(TILE_GRID - 1, TILE_GRID - 1);
  const tiles = map.tiles.slice(), cells = map.cells.slice();
  for (const b of list) {
    const [x0, y0, x1, y1] = b.src, w = x1 - x0, h = y1 - y0;
    const outside = new Uint8Array(w * h); const stack: number[] = [];
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) if ((i === 0 || j === 0 || i === w - 1 || j === h - 1) && tile(x0 + i, y0 + j) === bg) { outside[i * h + j] = 1; stack.push(i * h + j); }
    while (stack.length) { const k = stack.pop()!; const i = Math.floor(k / h), j = k % h;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, c = j + dj;
        if (a >= 0 && c >= 0 && a < w && c < h && !outside[a * h + c] && tile(x0 + a, y0 + c) === bg) { outside[a * h + c] = 1; stack.push(a * h + c); } } }
    for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) {
      const tx = b.x + i, ty = b.y + j; if (tx >= TILE_GRID || ty >= TILE_GRID || outside[i * h + j]) continue;
      tiles[tx * TILE_GRID + ty] = tile(x0 + i, y0 + j);
      for (let d = 0; d < 4; d++) { const sx = 2 * (x0 + i) + (d & 1), sy = 2 * (y0 + j) + (d >> 1); const f = cell(sx, sy);
        if (!(f & CELL_OUTSIDE)) cells[(2 * tx + (d & 1)) * CELL_GRID + 2 * ty + (d >> 1)] = f; } // keep all flags: 0x40000 blocked, walls are 0xc0000
    }
  }
  return { tiles, cells };
}

/** A castle gate: county cells that are wall while shut, and the tiles that show it open (BUILDING.MAP variant 1). */
export interface Gate { building: number; cells: { x: number; y: number }[]; tiles: { x: number; y: number; index: number }[] }
/**
 * Gates are the small runs of wall cells (at most 4) that variant 0 (intact) closes and variant 1 (damaged) leaves
 * open; larger runs are battle damage, not gates. The help text says gates open on a click (own side) or a juggernaut.
 */
export function findGates(buildingMap: ArrayBuffer, list: Building[]): Gate[] {
  const v = new DataView(buildingMap);
  const cell = (variant: number, cx: number, cy: number) => v.getUint32(0x30000 + (variant * CELL_GRID * CELL_GRID + cx * CELL_GRID + cy) * 4, true);
  const tile = (variant: number, x: number, y: number) => v.getUint32((variant * N_VARIANT + x * TILE_GRID + y) * 4, true);
  const gates: Gate[] = [];
  list.forEach((b, bi) => {
    const [x0, y0, x1, y1] = b.src; const key = (x: number, y: number) => `${x},${y}`;
    const open = new Set<string>();
    for (let x = 2 * x0; x < 2 * x1; x++) for (let y = 2 * y0; y < 2 * y1; y++) {
      const c0 = cell(0, x, y);
      if (!(c0 & CELL_OUTSIDE) && c0 & CELL_BLOCKED && !(cell(1, x, y) & CELL_BLOCKED)) open.add(key(x, y));
    }
    const seen = new Set<string>();
    for (const k of open) {
      if (seen.has(k)) continue;
      const run: { x: number; y: number }[] = []; const stack = [k]; seen.add(k);
      while (stack.length) { const [x, y] = stack.pop()!.split(',').map(Number); run.push({ x, y });
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = key(x + dx, y + dy); if (open.has(n) && !seen.has(n)) { seen.add(n); stack.push(n); } } }
      if (run.length > 4) continue;
      const tiles = new Map<string, { x: number; y: number; index: number }>();
      for (const c of run) { const tx = c.x >> 1, ty = c.y >> 1; tiles.set(key(tx, ty), { x: b.x + tx - x0, y: b.y + ty - y0, index: tile(1, tx, ty) }); }
      gates.push({ building: bi, cells: run.map((c) => ({ x: 2 * (b.x - x0) + c.x, y: 2 * (b.y - y0) + c.y })), tiles: [...tiles.values()] });
    }
  });
  return gates;
}
