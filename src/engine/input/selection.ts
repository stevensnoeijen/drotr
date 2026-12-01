import type { Point } from '../grid/pathfinding';

/** An axis-aligned rectangle by its corners, `x0 <= x1` and `y0 <= y1`. */
export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * The area a selection gesture covers: the rectangle between `a` and `b`
 * for a drag, or a square of `clickHalf` around `b` for a click.
 */
export function selectionBox(
  a: Point,
  b: Point,
  dragged: boolean,
  clickHalf = 16
): Box {
  return dragged
    ? {
        x0: Math.min(a.x, b.x),
        y0: Math.min(a.y, b.y),
        x1: Math.max(a.x, b.x),
        y1: Math.max(a.y, b.y),
      }
    : {
        x0: b.x - clickHalf,
        y0: b.y - clickHalf,
        x1: b.x + clickHalf,
        y1: b.y + clickHalf,
      };
}

export const inBox = (p: Point, box: Box): boolean =>
  p.x >= box.x0 && p.x <= box.x1 && p.y >= box.y0 && p.y <= box.y1;

/** Something that can be selected by where it stands. */
export interface Selectable {
  position?: Point;
  selected?: boolean;
}

/**
 * Replaces the selection: every entity that `canSelect` allows and that
 * stands in `box` is selected, every other one is deselected. Returns the
 * newly selected entities.
 */
export function selectInBox<E extends Selectable>(
  entities: Iterable<E>,
  box: Box,
  canSelect: (e: E) => boolean
): E[] {
  const picked: E[] = [];
  for (const e of entities) {
    e.selected = !!e.position && canSelect(e) && inBox(e.position, box);
    if (e.selected) picked.push(e);
  }
  return picked;
}

/** The first entity `match` allows within `radius` of `p`, e.g. the unit under the cursor. */
export function entityAt<E extends { position?: Point }>(
  entities: Iterable<E>,
  p: Point,
  radius: number,
  match: (e: E) => boolean = () => true
): E | undefined {
  for (const e of entities) {
    if (
      e.position &&
      match(e) &&
      Math.hypot(e.position.x - p.x, e.position.y - p.y) < radius
    ) {
      return e;
    }
  }
  return undefined;
}
