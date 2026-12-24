import type { Point } from '~/engine/grid/pathfinding';

/** How near (world pixels) a tap must be to one of our units to mean it, as for a click. */
const UNIT_RADIUS = 16;

export interface TapTarget {
  /** Whether any of our units is selected: only those can take an order. */
  selected: boolean;
  /** Where our living units are drawn. */
  ours: Iterable<Point>;
  /** Where the visible enemy under the finger is drawn, if there is one. */
  enemy?: Point;
}

/**
 * Whether a finger's tap on the map is an order for the selected units (the
 * mouse's right click) rather than a selection. A tap on one of our own
 * units selects it; where one stands in a fight with an enemy, the nearer of
 * the two is meant.
 */
export function tapIsOrder(p: Point, target: TapTarget): boolean {
  if (!target.selected) return false;
  const far = (q: Point) => Math.hypot(q.x - p.x, q.y - p.y);
  let nearest = Infinity;
  for (const q of target.ours) nearest = Math.min(nearest, far(q));
  return (
    nearest >= UNIT_RADIUS || (!!target.enemy && far(target.enemy) < nearest)
  );
}
