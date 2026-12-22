import type { Point } from './pathfinding';

/**
 * `goal`, or if it is not `open` the first open cell on the way back from it
 * to `from`, going one cell at a time along both axes until each is level
 * with `from`. Undefined when that way leads all the way back to `from`.
 */
export function walkBack(
  from: Point,
  goal: Point,
  open: (c: Point) => boolean
): Point | undefined {
  let c = goal;
  while (c.x !== from.x || c.y !== from.y) {
    if (open(c)) return c;
    c = {
      x: c.x + Math.sign(from.x - c.x),
      y: c.y + Math.sign(from.y - c.y),
    };
  }
  return undefined;
}
