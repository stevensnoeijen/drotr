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

/** How a group's places are shared out (see `placesNear`). */
export interface PlaceOptions {
  /** Cells (keys from `cellKey`) to keep clear of, such as units standing there. */
  taken?: ReadonlySet<number>;
  /** Cells (keys from `cellKey`) that get no place but that units walk through, such as a gateway. */
  keepClear?: ReadonlySet<number>;
  /** Cells each search looks at, at most. */
  maxNodes?: number;
  doorway?: Passable;
  /**
   * The way the group comes to `start`, cells ending there. Where it enters
   * the area the places take up, the places furthest from there go first.
   */
  approach?: readonly Point[];
}

/**
 * How much more room than the group covers that places are shared out over
 * when it is said where the group comes from and some of it are big: blocks
 * of different sizes do not fit together without gaps.
 */
const AREA_SLACK = 1.25;

/**
 * Places for a group sent to `start`, one for each entry of `footprints`
 * (cells per side of the unit, 1 or more): the top-left cell of a block that
 * fits on `passable` and overlaps no `taken` cell (keys from `cellKey`) nor
 * any other place, in the order given. A big unit searches walking at its
 * own size, from the cell nearest `start` it fits on, so it is not given a
 * place it could only reach through a gap too narrow for it.
 *
 * The places are the cells fewest steps from `start`, so a group sent into
 * a courtyard fills the courtyard before it spills out of its gate, and never
 * gets places behind a wall that are near only as the crow flies. Without an
 * `approach` each unit takes the free place fewest steps from `start`. With
 * one, the area those take up (with some room to spare for big units) is
 * filled from the far side: each unit takes the free place in it furthest in steps from
 * where the approach enters it, so units given in the order they arrive
 * never have to pass through the ones before them. Big units are placed
 * after all the one-cell ones, each at the furthest place it can still walk
 * to from the entrance past the places already given out: so they stand
 * nearest the way in, at the edge of the crowd, and never in a hole inside
 * it that the small units around would shut. A unit that finds no
 * room there takes the free place fewest steps from `start`. null for a unit
 * with no place within `maxNodes` cells; every place is null when `start` is
 * not passable.
 */
export function placesNear(
  passable: Passable,
  size: number,
  start: Point,
  footprints: readonly number[],
  { taken, keepClear, maxNodes = 4096, doorway, approach }: PlaceOptions = {}
): (Point | null)[] {
  const used = new Set(taken);
  const key = (c: Point) => cellKey(size, c.x, c.y);
  const single = fitsBlock(passable, size, 1);
  const near = walkOrder(single, size, start, maxNodes, Infinity, doorway);
  // Per footprint: the cells it can walk to in order, which of them those
  // are, and how far the search for a free one got. A cell passed over stays
  // unusable, as places only fill up.
  const orders = new Map<
    number,
    { cells: Point[]; reach: Set<number>; at: number }
  >();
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
      o = { cells, reach: new Set(cells.map(key)), at: 0 };
      orders.set(n, o);
    }
    return o;
  };
  const block = (c: Point, n: number) => {
    const keys: number[] = [];
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        keys.push(cellKey(size, c.x + dx, c.y + dy));
      }
    }
    return keys;
  };
  /** Not taken: walkable past the places given out. */
  const passing = (c: Point, n: number) =>
    !block(c, n).some((k) => used.has(k));
  /** Free for a place: not taken, nor a cell to keep clear. */
  const free = (c: Point, n: number) =>
    !block(c, n).some((k) => used.has(k) || !!keepClear?.has(k));

  // The area to fill from the far side, and how far each cell of it is from
  // where the group comes in.
  const area = footprints.reduce((t, n) => t + n * n, 0);
  const mixed = footprints.some((n) => n > 1);
  const region = approach?.length
    ? near.cells.slice(0, Math.ceil(mixed ? area * AREA_SLACK : area))
    : [];
  const depth = new Map<number, number>();
  let fromEntrance: Point[] = [];
  if (region.length) {
    const inside = new Set(region.map(key));
    const entrance =
      approach!.findLast((c) => !inside.has(key(c))) ?? approach![0];
    const from = walkOrder(single, size, entrance, maxNodes, Infinity, doorway);
    from.cells.forEach((c, i) => depth.set(key(c), from.steps[i]));
    fromEntrance = from.cells;
  }
  /**
   * The cells a unit of `n` cells a side can walk to from the entrance
   * without passing a place given out already; for one cell, all it can
   * walk to.
   */
  const openFor = (n: number) => {
    if (n === 1) return orderFor(1).reach;
    const fits = fitsBlock(passable, size, n);
    const open = (x: number, y: number) => fits(x, y) && passing({ x, y }, n);
    const from = fromEntrance.find((c) => open(c.x, c.y));
    if (!from) return new Set<number>();
    const cells = walkOrder(open, size, from, maxNodes, Infinity, doorway);
    return new Set(cells.cells.map(key));
  };
  const farthest = (n: number, reach = orderFor(n).reach) => {
    let best: Point | undefined;
    let most = -Infinity;
    for (const c of region) {
      const k = key(c);
      const d = depth.get(k) ?? -1;
      if (d > most && reach.has(k) && free(c, n)) {
        most = d;
        best = c;
      }
    }
    return best;
  };
  const nearest = (n: number) => {
    const o = orderFor(n);
    while (o.at < o.cells.length && !free(o.cells[o.at], n)) o.at++;
    return o.cells[o.at];
  };

  const place = (n: number) => {
    const c =
      (n > 1 && region.length ? farthest(n, openFor(n)) : undefined) ??
      farthest(n) ??
      nearest(n);
    if (!c) return null;
    for (const k of block(c, n)) used.add(k);
    return c;
  };
  // Filling from the far side, the one-cell units go first.
  const places: (Point | null)[] = new Array(footprints.length).fill(null);
  const order = footprints.map((n, i) => ({ n, i }));
  if (region.length) order.sort((a, b) => +(a.n > 1) - +(b.n > 1));
  for (const { n, i } of order) places[i] = place(n);
  return places;
}
