import type { GameData } from '../data/gamedata';
import type { Building } from '../formats/map';
import type { Point } from './pathfinding';

/**
 * Cell where an army arriving from `from` enters `county`: the EXE's entry table (FUN_00424e61, stored [row, col]).
 * The table has no entry for two pairs (Braila from Giurgiu, Giurgiu from Ostrov); for those we use the map edge
 * that faces the neighbour on the council map (design choice).
 */
export function entryCell(gd: GameData, county: number, from: number): Point {
  const e = gd.counties[county].entries[String(from)];
  if (e && e[0] !== null && e[1] !== null) return { x: e[1], y: e[0] };
  const centre = (i: number) => { const p = gd.counties[i].piece; return { x: p.dx + p.w / 2, y: p.dy + p.h / 2 }; };
  const a = centre(county), b = centre(from); const dx = b.x - a.x, dy = b.y - a.y;
  const t = 127 / Math.max(Math.abs(dx), Math.abs(dy), 1e-6);
  return { x: Math.round(Math.min(254, Math.max(1, 128 + dx * t))), y: Math.round(Math.min(254, Math.max(1, 128 + dy * t))) };
}

/** A point `n` of the way from `c` towards the map centre. */
export const inward = (c: Point, n: number): Point => ({ x: Math.round(c.x + (128 - c.x) * n), y: Math.round(c.y + (128 - c.y) * n) });

/** Defenders hold the stronghold or fortification courtyard (kind 2/3) when the county has one, else the middle ground. */
export function defendPoint(buildings: Building[], entry: Point): Point {
  const keep = buildings.find((b) => b.kind === 2) ?? buildings.find((b) => b.kind === 3);
  return keep ? { x: (keep.x + (keep.src[2] - keep.src[0]) / 2) * 2, y: (keep.y + (keep.src[3] - keep.src[1]) / 2) * 2 } : inward(entry, 0.45);
}

/** Connected open ground (4-connected), so armies are never placed where the other side cannot reach them. */
export function openGround(passable: (x: number, y: number) => boolean, size = 256) {
  const comp = new Int32Array(size * size).fill(-1); const sizes: number[] = [];
  for (let s = 0; s < size * size; s++) {
    if (comp[s] >= 0 || !passable(s % size, (s / size) | 0)) continue;
    const id = sizes.length; let n = 0; const stack = [s]; comp[s] = id;
    while (stack.length) { const k = stack.pop()!; n++; const x = k % size, y = (k / size) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue; const nk = ny * size + nx;
        if (comp[nk] < 0 && passable(nx, ny)) { comp[nk] = id; stack.push(nk); } } }
    sizes.push(n);
  }
  const main = sizes.indexOf(Math.max(...sizes));
  const onMain = (x: number, y: number) => x >= 0 && y >= 0 && x < size && y < size && comp[y * size + x] === main;
  /** Nearest cell of the main open ground to `p` (square spiral). */
  const near = (p: Point): Point => {
    for (let r = 0; r < size; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && onMain(p.x + dx, p.y + dy)) return { x: p.x + dx, y: p.y + dy };
    return p;
  };
  return { onMain, near };
}
