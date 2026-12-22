import { canStep, STEPS, type Passable, type Point } from './pathfinding';

/** The key of the cell (x, y) on a `size` x `size` grid: `y * size + x`. */
export const cellKey = (size: number, x: number, y: number): number =>
  y * size + x;

/**
 * Whether an `n` x `n` block with its top-left cell at (x, y) lies on the
 * `size` x `size` grid and on `passable` cells only.
 */
export function fitsBlock(
  passable: Passable,
  size: number,
  n: number
): Passable {
  return (x, y) => {
    if (x < 0 || y < 0 || x + n > size || y + n > size) return false;
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        if (!passable(x + dx, y + dy)) return false;
      }
    }
    return true;
  };
}

/** Cells reached by `walkOrder`, with how many steps each is from the start. */
export interface WalkOrder {
  cells: Point[];
  steps: number[];
}

/**
 * The cells a unit can walk to from `start` (start included), walking like
 * `findPath` does (eight ways, not diagonally past a blocked corner except
 * through a `doorway`), in order of fewest steps: a breadth-first search.
 * It stops after `maxNodes` cells and does not go further than `maxSteps`
 * steps. Empty when `start` itself is not passable.
 */
export function walkOrder(
  passable: Passable,
  size: number,
  start: Point,
  maxNodes = size * size,
  maxSteps = Infinity,
  doorway?: Passable
): WalkOrder {
  const cells: Point[] = [];
  const steps: number[] = [];
  const inGrid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < size && y < size;
  if (!inGrid(start.x, start.y) || !passable(start.x, start.y)) {
    return { cells, steps };
  }
  const seen = new Set([cellKey(size, start.x, start.y)]);
  cells.push(start);
  steps.push(0);
  for (let i = 0; i < cells.length && cells.length < maxNodes; i++) {
    const { x, y } = cells[i];
    if (steps[i] >= maxSteps) continue;
    for (const [dx, dy] of STEPS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inGrid(nx, ny)) continue;
      const k = cellKey(size, nx, ny);
      if (seen.has(k) || !canStep(passable, x, y, dx, dy, doorway)) continue;
      seen.add(k);
      cells.push({ x: nx, y: ny });
      steps.push(steps[i] + 1);
      if (cells.length >= maxNodes) break;
    }
  }
  return { cells, steps };
}

/**
 * Places for a group sent to `start`, one for each entry of `footprints`
 * (cells per side of the unit, 1 or more): the top-left cell of a block that
 * fits on `passable`, overlaps no `taken` cell (keys from `cellKey`) nor any
 * other place, and is as few steps from `start` as it can be. A big unit
 * searches walking at its own size, from the cell nearest `start` it fits
 * on, so it is not given a place it could only reach through a gap too
 * narrow for it. So a group sent into a courtyard fills the courtyard before
 * it spills out of its gate, and never gets places behind a wall that are
 * near only as the crow flies. Bigger units are placed first, as they need
 * more room, then in the order given. null for a unit with no place within
 * `maxNodes` cells; every place is null when `start` is not passable.
 */
export function placesNear(
  passable: Passable,
  size: number,
  start: Point,
  footprints: readonly number[],
  taken: ReadonlySet<number> = new Set(),
  maxNodes = 4096,
  doorway?: Passable
): (Point | null)[] {
  const used = new Set(taken);
  const single = fitsBlock(passable, size, 1);
  const near = walkOrder(single, size, start, maxNodes, Infinity, doorway);
  // Per footprint: the cells in walking order and how far the search for a
  // free one got. A cell passed over stays unusable, as places only fill up.
  const orders = new Map<number, { cells: Point[]; at: number }>();
  const orderFor = (n: number) => {
    let o = orders.get(n);
    if (!o) {
      const fits = fitsBlock(passable, size, n);
      const from = n > 1 && near.cells.find((c) => fits(c.x, c.y));
      const cells =
        n === 1
          ? near.cells
          : from
            ? walkOrder(fits, size, from, maxNodes, Infinity, doorway).cells
            : [];
      o = { cells, at: 0 };
      orders.set(n, o);
    }
    return o;
  };
  const block = (c: Point, n: number) => {
    const keys: number[] = [];
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++)
        keys.push(cellKey(size, c.x + dx, c.y + dy));
    }
    return keys;
  };
  const out: (Point | null)[] = footprints.map(() => null);
  const turns = footprints
    .map((_, i) => i)
    .sort((a, b) => footprints[b] - footprints[a] || a - b);
  for (const i of turns) {
    const n = footprints[i];
    const o = orderFor(n);
    while (
      o.at < o.cells.length &&
      block(o.cells[o.at], n).some((k) => used.has(k))
    ) {
      o.at++;
    }
    const c = o.cells[o.at];
    if (!c) continue;
    out[i] = c;
    for (const k of block(c, n)) used.add(k);
  }
  return out;
}
