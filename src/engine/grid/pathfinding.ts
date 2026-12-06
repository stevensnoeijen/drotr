/** A cell (or pixel) position. */
export interface Point {
  x: number;
  y: number;
}

/** Whether a unit may stand on the cell (x, y). */
export type Passable = (x: number, y: number) => boolean;

/**
 * Nearest passable cell to `p` (square spiral), or null if there is none
 * within `maxR` cells. Used when an order or target lands on a wall or tree.
 */
export function nearestPassable(
  passable: Passable,
  p: Point,
  maxR = 12
): Point | null {
  if (passable(p.x, p.y)) return p;
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (
          Math.max(Math.abs(dx), Math.abs(dy)) === r &&
          passable(p.x + dx, p.y + dy)
        ) {
          return { x: p.x + dx, y: p.y + dy };
        }
      }
    }
  }
  return null;
}

/** Cost of a straight step; a diagonal costs `DIAGONAL_COST` (about 16 * sqrt 2). */
export const STRAIGHT_COST = 16;
export const DIAGONAL_COST = 23;

/**
 * Search steps (expanded cells) that several searches share, e.g. all units
 * in one game tick. Each search spends what it expands; once nothing is
 * left, callers should put off new searches until it is refilled.
 */
export interface SearchBudget {
  left: number;
}

/** Whether a new search may start: there is no budget, or some of it is left. */
export const canSearch = (budget?: SearchBudget): boolean =>
  !budget || budget.left > 0;

/**
 * 8-connected A* on a `size` x `size` cell grid, without cutting corners.
 * Typed arrays keep a full 256x256 search fast.
 *
 * Costs follow the original's pathfinder (FUN_00422b30, FUN_00422fa0): 16
 * for a straight step, 23 for a diagonal, and a Manhattan distance x 16
 * estimate. The estimate overshoots where diagonals help, so the search
 * heads for the goal greedily and finds near-shortest paths, expanding far
 * fewer cells than an exact one.
 *
 * A blocked goal is moved to the nearest passable cell. `doorway` cells may be
 * entered diagonally between two blocked cells (e.g. an entrance that is only
 * reachable diagonally). `maxNodes` bounds the search, for local chases.
 * The cells it expands are taken from `budget`, if given.
 *
 * Returns the cells from `start` (exclusive) to the goal, or null.
 */
export function findPath(
  passable: Passable,
  size: number,
  start: Point,
  goalIn: Point,
  maxNodes = size * size,
  doorway?: Passable,
  budget?: SearchBudget
): Point[] | null {
  const goal = nearestPassable(passable, goalIn);
  if (!goal) return null;
  if (goal.x === start.x && goal.y === start.y) return [];
  const n = size * size;
  const g = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heapK = new Int32Array(n * 4);
  const heapF = new Float32Array(n * 4);
  let len = 0;
  const swap = (a: number, b: number) => {
    [heapK[a], heapK[b]] = [heapK[b], heapK[a]];
    [heapF[a], heapF[b]] = [heapF[b], heapF[a]];
  };
  const push = (f: number, k: number) => {
    let i = len++;
    heapK[i] = k;
    heapF[i] = f;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= heapF[i]) break;
      swap(p, i);
      i = p;
    }
  };
  const pop = () => {
    const top = heapK[0];
    len--;
    heapK[0] = heapK[len];
    heapF[0] = heapF[len];
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < len && heapF[l] < heapF[m]) m = l;
      if (r < len && heapF[r] < heapF[m]) m = r;
      if (m === i) break;
      swap(m, i);
      i = m;
    }
    return top;
  };
  const h = (x: number, y: number) =>
    (Math.abs(x - goal.x) + Math.abs(y - goal.y)) * STRAIGHT_COST;
  const sk = start.y * size + start.x;
  const gk = goal.y * size + goal.x;
  g[sk] = 0;
  push(h(start.x, start.y), sk);
  let expanded = 0;
  const done = (path: Point[] | null) => {
    if (budget) budget.left -= expanded;
    return path;
  };
  while (len > 0 && expanded < maxNodes) {
    const k = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    expanded++;
    if (k === gk) {
      const path: Point[] = [];
      for (let c = k; c !== sk; c = came[c]) {
        path.push({ x: c % size, y: (c / size) | 0 });
      }
      return done(path.reverse());
    }
    const x = k % size;
    const y = (k / size) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || !passable(nx, ny)) {
          continue;
        }
        // No squeezing past corners, except through a doorway cell.
        const cutsCorner =
          dx && dy && (!passable(x + dx, y) || !passable(x, y + dy));
        if (cutsCorner && !(doorway && (doorway(nx, ny) || doorway(x, y)))) {
          continue;
        }
        const nk = ny * size + nx;
        if (closed[nk]) continue;
        const ng = g[k] + (dx && dy ? DIAGONAL_COST : STRAIGHT_COST);
        if (ng < g[nk]) {
          g[nk] = ng;
          came[nk] = k;
          push(ng + h(nx, ny), nk);
        }
      }
    }
  }
  return done(null);
}
