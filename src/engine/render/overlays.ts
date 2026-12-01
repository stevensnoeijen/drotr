import type { Graphics } from 'pixi.js';

import type { Point } from '../grid/pathfinding';

/** What to draw over one unit: a health bar, optionally a selection ring and status lights. */
export interface UnitMarker {
  /** Centre of the unit in world pixels. */
  x: number;
  y: number;
  /** Health bar width, and how far its top sits above the centre. */
  barWidth: number;
  barRise: number;
  /** Health share, 0..1. */
  health: number;
  barColor: number;
  /** An ellipse around the unit's feet, `dy` below its centre. */
  ring?: { rx: number; ry: number; dy: number; color: number };
  /** Dots just above the bar's left and right ends. */
  lights?: { left?: number; right?: number };
}

const BAR_HEIGHT = 3;
const LIGHT_RADIUS = 1.6;

/** Draws unit markers into `g` (which the caller clears once per frame). */
export function drawUnitMarkers(g: Graphics, markers: Iterable<UnitMarker>) {
  for (const m of markers) {
    const x0 = m.x - m.barWidth / 2;
    const top = m.y - m.barRise;
    g.rect(x0, top, m.barWidth, BAR_HEIGHT)
      .fill(0x000000)
      .rect(
        x0,
        top,
        m.barWidth * Math.max(0, Math.min(1, m.health)),
        BAR_HEIGHT
      )
      .fill(m.barColor);
    if (m.ring) {
      g.ellipse(m.x, m.y + m.ring.dy, m.ring.rx, m.ring.ry).stroke({
        color: m.ring.color,
        width: 1,
      });
    }
    if (m.lights?.left !== undefined) {
      g.circle(x0, top - 4, LIGHT_RADIUS).fill(m.lights.left);
    }
    if (m.lights?.right !== undefined) {
      g.circle(x0 + m.barWidth, top - 4, LIGHT_RADIUS).fill(m.lights.right);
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

/** Draws shots in flight as small dots on an arc. */
export function drawShots(
  g: Graphics,
  shots: Iterable<Shot>,
  style: { arc?: number; radius?: number; color?: number } = {}
) {
  const { arc = 18, radius = 2, color = 0x222222 } = style;
  for (const s of shots) {
    const p = shotPosition(s, arc);
    g.circle(p.x, p.y, radius).fill(color);
  }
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
