import type { Graphics } from 'pixi.js';

import type { Point } from '../grid/pathfinding';

/**
 * A selection box over one unit, in whole world pixels: corners (x0, y0) and
 * (x1, y1), both inclusive, with a health bar as its bottom edge and two
 * corner lights.
 */
export interface SelectionBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Length of the health bar's fill in pixels, counted from x0 + 1. */
  fill: number;
  fillColor: number;
  /** "L"-shaped lights inside the top-left and top-right corners. */
  lights?: { left?: number; right?: number };
}

/** The part of the world on screen, in whole pixels, edges inclusive. */
export interface ViewRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** One solid run of pixels. */
export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
  color: number;
}

const FRAME = 0x000000;

/**
 * The pixels of a selection box, cut by the view the way the original does
 * it: the corner ticks, bottom line and lights only show when the whole box
 * is on screen; a box cut by an edge keeps just its health bar (the black
 * row above it and the fill row), and only while those rows are on screen.
 */
export function selectionBoxRects(
  b: SelectionBox,
  view: ViewRect
): PixelRect[] {
  let { x0, y0, x1, y1, fill } = b;
  let left = true;
  let top = true;
  let right = true;
  let bottomIn = true;
  if (x0 > view.right || y0 > view.bottom || x1 < view.left || y1 < view.top)
    return [];
  if (x0 < view.left) {
    // The bar keeps its place: it loses the part cut off on the left.
    fill += x0 - view.left;
    x0 = view.left;
    left = false;
  }
  if (y0 < view.top) {
    y0 = view.top;
    top = false;
  }
  if (x1 > view.right) {
    x1 = view.right;
    right = false;
  }
  if (y1 > view.bottom) {
    y1 = view.bottom;
    bottomIn = false;
  }
  fill = Math.max(0, Math.min(fill, x1 - x0 - 1));

  const out: PixelRect[] = [];
  const hLine = (xa: number, xb: number, y: number, color: number) => {
    if (xb >= xa) out.push({ x: xa, y, w: xb - xa + 1, h: 1, color });
  };
  const vLine = (ya: number, yb: number, x: number, color: number) => {
    if (yb >= ya) out.push({ x, y: ya, w: 1, h: yb - ya + 1, color });
  };
  const whole = left && top && right && bottomIn;
  if (whole) {
    vLine(y0, y0 + 2, x0, FRAME);
    vLine(y1 - 2, y1, x0, FRAME);
    hLine(x0, x0 + 2, y0, FRAME);
    hLine(x1 - 2, x1, y0, FRAME);
    vLine(y0, y0 + 2, x1, FRAME);
    vLine(y1 - 2, y1, x1, FRAME);
    hLine(x0, x1, y1, FRAME);
  }
  if (y1 < view.bottom - 2 && y1 > view.top + 2 && (left || right)) {
    hLine(x0, x1, y1 - 2, FRAME);
    // A fill of one pixel or less is not drawn, and its pixel stays open.
    if (fill > 1) hLine(x0 + 1, x0 + fill, y1 - 1, b.fillColor);
    hLine(x0 + 1 + fill, x1, y1 - 1, FRAME);
  }
  if (whole) {
    const l = b.lights?.left;
    if (l !== undefined) {
      hLine(x0 + 1, x0 + 2, y0 + 1, l);
      vLine(y0 + 2, y0 + 2, x0 + 1, l);
    }
    const r = b.lights?.right;
    if (r !== undefined) {
      hLine(x1 - 2, x1 - 1, y0 + 1, r);
      vLine(y0 + 2, y0 + 2, x1 - 1, r);
    }
  }
  return out;
}

/** Draws selection boxes into `g` (which the caller clears once per frame). */
export function drawSelectionBoxes(
  g: Graphics,
  boxes: Iterable<SelectionBox>,
  view: ViewRect
) {
  for (const b of boxes) {
    for (const r of selectionBoxRects(b, view)) {
      g.rect(r.x, r.y, r.w, r.h).fill(r.color);
    }
  }
}

/** A shot in flight from `from` to `to`, `t` of `duration` seconds along. */
export interface Shot {
  from: Point;
  to: Point;
  t: number;
  duration: number;
}

/** Where a shot is: along the straight line, lifted by an arc of `arc` pixels at mid-flight. */
export function shotPosition(s: Shot, arc: number): Point {
  const k = s.duration > 0 ? Math.min(1, s.t / s.duration) : 1;
  return {
    x: s.from.x + (s.to.x - s.from.x) * k,
    y: s.from.y + (s.to.y - s.from.y) * k - Math.sin(k * Math.PI) * arc,
  };
}

/** Short-lived rings that acknowledge a click on the map (an order, a gate). */
export interface Pings {
  add(x: number, y: number, radius: number, color: number): void;
  /** Ages the pings by `dt` seconds and draws the live ones, fading out, into `g`. */
  draw(g: Graphics, dt: number): void;
  readonly count: number;
}

export function createPings(lifeSeconds = 0.5): Pings {
  let pings: { x: number; y: number; r: number; color: number; age: number }[] =
    [];
  return {
    add(x, y, r, color) {
      pings.push({ x, y, r, color, age: 0 });
    },
    draw(g, dt) {
      for (const p of pings) p.age += dt;
      pings = pings.filter((p) => p.age < lifeSeconds);
      for (const p of pings) {
        g.circle(p.x, p.y, p.r).stroke({
          color: p.color,
          width: 2,
          alpha: 1 - p.age / lifeSeconds,
        });
      }
    },
    get count() {
      return pings.length;
    },
  };
}
