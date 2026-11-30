import type { Passable, Point } from './pathfinding';

/** The largest 4-connected region of passable cells, and lookups into it. */
export interface OpenGround {
  /** Whether (x, y) belongs to the main region. */
  onMain(x: number, y: number): boolean;
  /** Nearest cell of the main region to `p` (square spiral); `p` itself if the region is empty. */
  near(p: Point): Point;
}

/**
 * Finds the main open ground: the largest 4-connected component of passable
 * cells on a `size` x `size` grid. Placing units only on it guarantees that
 * the other side can reach them.
 */
export function openGround(passable: Passable, size = 256): OpenGround {
  const comp = new Int32Array(size * size).fill(-1);
  const sizes: number[] = [];
  for (let s = 0; s < size * size; s++) {
    if (comp[s] >= 0 || !passable(s % size, (s / size) | 0)) continue;
    const id = sizes.length;
    let n = 0;
    const stack = [s];
    comp[s] = id;
    while (stack.length) {
      const k = stack.pop()!;
      n++;
      const x = k % size;
      const y = (k / size) | 0;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const nk = ny * size + nx;
        if (comp[nk] < 0 && passable(nx, ny)) {
          comp[nk] = id;
          stack.push(nk);
        }
      }
    }
    sizes.push(n);
  }
  const main = sizes.length ? sizes.indexOf(Math.max(...sizes)) : -1;
  const onMain = (x: number, y: number) =>
    main >= 0 &&
    x >= 0 &&
    y >= 0 &&
    x < size &&
    y < size &&
    comp[y * size + x] === main;
  const near = (p: Point): Point => {
    for (let r = 0; r < size; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (
            Math.max(Math.abs(dx), Math.abs(dy)) === r &&
            onMain(p.x + dx, p.y + dy)
          ) {
            return { x: p.x + dx, y: p.y + dy };
          }
        }
      }
    }
    return p;
  };
  return { onMain, near };
}
