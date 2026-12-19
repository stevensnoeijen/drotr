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
 * The point an entity is picked by: where it is drawn. By default its
 * position; a game that draws a unit elsewhere passes its own.
 */
export type PickPoint<E> = (e: E) => Point | undefined;

/**
 * How a selection gesture treats what is already selected: `replace` it,
 * `add` to it, or `toggle` what the gesture covers.
 */
export type SelectMode = 'replace' | 'add' | 'toggle';

/**
 * Selects the entities that `canSelect` allows and that stand in `box` (by
 * `at`). In `replace` mode every other entity is deselected; in `add` mode
 * they are selected and nothing else changes; in `toggle` mode each of them
 * flips and nothing else changes. Returns those entities in the box, also the
 * ones a toggle has just deselected.
 */
export function selectInBox<E extends Selectable>(
  entities: Iterable<E>,
  box: Box,
  canSelect: (e: E) => boolean,
  at: PickPoint<E> = (e) => e.position,
  mode: SelectMode = 'replace'
): E[] {
  const picked: E[] = [];
  for (const e of entities) {
    const p = at(e);
    const hit = !!p && canSelect(e) && inBox(p, box);
    if (mode === 'replace') e.selected = hit;
    if (!hit) continue;
    if (mode === 'add') e.selected = true;
    else if (mode === 'toggle') e.selected = !e.selected;
    picked.push(e);
  }
  return picked;
}

/** The first entity `match` allows within `radius` of `p` (by `at`), e.g. the unit under the cursor. */
export function entityAt<E extends { position?: Point }>(
  entities: Iterable<E>,
  p: Point,
  radius: number,
  match: (e: E) => boolean = () => true,
  at: PickPoint<E> = (e) => e.position
): E | undefined {
  for (const e of entities) {
    const q = at(e);
    if (q && match(e) && Math.hypot(q.x - p.x, q.y - p.y) < radius) {
      return e;
    }
  }
  return undefined;
}
