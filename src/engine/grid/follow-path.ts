import type { Passable, Point } from './pathfinding';

/**
 * The path of a unit at `start` that walks beside a leader at `leaderStart`:
 * the leader's path shifted by the distance between them, so the group keeps
 * its shape on the way and arrives as it set out. The shifted path is cut at
 * its first cell that is off the `size` x `size` grid or not passable; from
 * the cell before it, `rejoin` finds the way to the shifted destination. If
 * it finds none, the unit walks the part it has. An empty leader path (the
 * leader is there already) gives an empty one.
 */
export function followPath(
  start: Point,
  leaderStart: Point,
  leaderPath: readonly Point[],
  passable: Passable,
  size: number,
  rejoin: (from: Point, to: Point) => Point[] | null
): Point[] {
  const dx = start.x - leaderStart.x;
  const dy = start.y - leaderStart.y;
  const path: Point[] = [];
  for (const p of leaderPath) {
    const c = { x: p.x + dx, y: p.y + dy };
    if (c.x < 0 || c.y < 0 || c.x >= size || c.y >= size) break;
    if (!passable(c.x, c.y)) break;
    path.push(c);
  }
  if (path.length === leaderPath.length) return path;
  const end = leaderPath[leaderPath.length - 1];
  const rest = rejoin(path.at(-1) ?? start, { x: end.x + dx, y: end.y + dy });
  return rest ? [...path, ...rest] : path;
}
