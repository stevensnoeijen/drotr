import {
  Container,
  Rectangle,
  Sprite,
  type FederatedPointerEvent,
} from 'pixi.js';

import type { ArtLibrary, Rect } from '../assets/art-library';

/** An area relative to the slider's origin. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Geometry of a slider: a knob that moves one pixel per value step along a
 * track, with an arrow button at each end.
 */
export interface SliderLayout {
  /** Highest value; the lowest is 0. */
  max: number;
  /** Knob size and its position at value 0 (it moves right by the value). */
  knob: Area;
  /** Track hit band: from `x` to `end`, `y` and `h` tall. */
  track: { x: number; end: number; y: number; h: number };
  /** The two arrow buttons. */
  left: Area;
  right: Area;
  /** Change per arrow click and per click on the track beside the knob. */
  arrowStep: number;
  pageStep: number;
}

/** What a point on the slider hits. */
export type SliderPart = 'knob' | 'left' | 'right' | 'pageLeft' | 'pageRight';

const inside = (a: Area, x: number, y: number) =>
  x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;

/** A value forced into the slider's range, in whole steps. */
export const clampValue = (l: SliderLayout, v: number) =>
  Math.max(0, Math.min(l.max, Math.round(v)));

/** Where the knob is at `value`. */
export const knobArea = (l: SliderLayout, value: number): Area => ({
  ...l.knob,
  x: l.knob.x + clampValue(l, value),
});

/**
 * The part of the slider at (x, y), relative to its origin: the knob first,
 * then the arrows, then the track left or right of the knob.
 */
export function sliderPart(
  l: SliderLayout,
  value: number,
  x: number,
  y: number
): SliderPart | null {
  const knob = knobArea(l, value);
  if (inside(knob, x, y)) return 'knob';
  if (inside(l.left, x, y)) return 'left';
  if (inside(l.right, x, y)) return 'right';
  const t = l.track;
  if (y < t.y || y >= t.y + t.h) return null;
  if (x >= t.x && x < knob.x) return 'pageLeft';
  if (x >= knob.x + knob.w && x < t.end) return 'pageRight';
  return null;
}

/** The value after pressing `part` (the knob itself does not step). */
export function pressValue(
  l: SliderLayout,
  value: number,
  part: SliderPart
): number {
  const v = clampValue(l, value);
  switch (part) {
    case 'left':
      return clampValue(l, v - l.arrowStep);
    case 'right':
      return clampValue(l, v + l.arrowStep);
    case 'pageLeft':
      return clampValue(l, v - l.pageStep);
    case 'pageRight':
      return clampValue(l, v + l.pageStep);
    default:
      return v;
  }
}

/** The value while dragging the knob `dx` pixels from where it was at `from`. */
export const dragValue = (l: SliderLayout, from: number, dx: number) =>
  clampValue(l, from + Math.round(dx));

/** The value after an arrow key, or null for other keys. */
export function keyValue(
  l: SliderLayout,
  value: number,
  key: string
): number | null {
  if (key === 'ArrowLeft') return pressValue(l, value, 'left');
  if (key === 'ArrowRight') return pressValue(l, value, 'right');
  return null;
}

/** Smallest rectangle around all the parts, for hit testing. */
const bounds = (l: SliderLayout): Rectangle => {
  const areas = [
    l.left,
    l.right,
    { x: l.knob.x, y: l.knob.y, w: l.max + l.knob.w, h: l.knob.h },
    { x: l.track.x, y: l.track.y, w: l.track.end - l.track.x, h: l.track.h },
  ];
  const x0 = Math.min(...areas.map((a) => a.x));
  const y0 = Math.min(...areas.map((a) => a.y));
  const x1 = Math.max(...areas.map((a) => a.x + a.w));
  const y1 = Math.max(...areas.map((a) => a.y + a.h));
  return new Rectangle(x0, y0, x1 - x0, y1 - y0);
};

export interface SliderOptions<N extends string> {
  art: ArtLibrary<N>;
  sheet: N;
  layout: SliderLayout;
  x: number;
  y: number;
  value: number;
  /** Knob image. */
  knob: Rect;
  /** Pressed-arrow image, drawn over the arrow while it is held. */
  pressed?: Rect;
  onChange: (value: number) => void;
  /** Called when the slider is pressed (to take the arrow-key focus). */
  onFocus?: () => void;
}

/**
 * A horizontal slider drawn from art: the knob is dragged or stepped by the
 * arrows and by clicks on the track beside it (the background art holds the
 * track itself).
 */
export class Slider<N extends string = string> extends Container {
  private knob: Sprite;
  private arrow: Sprite | null = null;
  private held: 'left' | 'right' | null = null;
  private drag: { start: number; from: number } | null = null;
  private v: number;

  constructor(private readonly opts: SliderOptions<N>) {
    super();
    const l = opts.layout;
    this.v = clampValue(l, opts.value);
    this.position.set(opts.x, opts.y);
    if (opts.pressed) {
      this.arrow = new Sprite(opts.art.texture(opts.sheet, opts.pressed));
      this.arrow.visible = false;
      this.addChild(this.arrow);
    }
    this.knob = new Sprite(opts.art.texture(opts.sheet, opts.knob));
    this.addChild(this.knob);
    this.place();
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.hitArea = bounds(l);
    this.on('pointerdown', (e: FederatedPointerEvent) => this.down(e));
    this.on('globalpointermove', (e: FederatedPointerEvent) => this.move(e));
    this.on('pointerup', () => this.up());
    this.on('pointerupoutside', () => this.up());
  }

  get value() {
    return this.v;
  }

  /** Sets the value without reporting it. */
  set value(v: number) {
    this.v = clampValue(this.opts.layout, v);
    this.place();
  }

  /** Steps the value for an arrow key; true when the key was used. */
  handleKey(key: string): boolean {
    const n = keyValue(this.opts.layout, this.v, key);
    if (n === null) return false;
    this.set(n);
    return true;
  }

  private set(v: number) {
    const n = clampValue(this.opts.layout, v);
    if (n === this.v) return;
    this.v = n;
    this.place();
    this.opts.onChange(n);
  }

  private place() {
    const k = knobArea(this.opts.layout, this.v);
    this.knob.position.set(k.x, k.y);
    if (this.arrow) {
      const a =
        this.held === 'right' ? this.opts.layout.right : this.opts.layout.left;
      this.arrow.position.set(a.x, a.y);
      this.arrow.visible = this.held !== null;
    }
  }

  private down(e: FederatedPointerEvent) {
    if (e.button !== 0) return;
    this.opts.onFocus?.();
    const p = this.toLocal(e.global);
    const part = sliderPart(this.opts.layout, this.v, p.x, p.y);
    if (!part) return;
    if (part === 'knob') {
      this.drag = { start: e.global.x, from: this.v };
      return;
    }
    if (part === 'left' || part === 'right') {
      this.held = part;
      this.place();
    }
    this.set(pressValue(this.opts.layout, this.v, part));
  }

  private move(e: FederatedPointerEvent) {
    if (this.drag) {
      this.set(
        dragValue(
          this.opts.layout,
          this.drag.from,
          e.global.x - this.drag.start
        )
      );
    } else if (this.held) {
      // Sliding off a held arrow lets it go.
      const p = this.toLocal(e.global);
      if (sliderPart(this.opts.layout, this.v, p.x, p.y) !== this.held)
        this.up();
    }
  }

  private up() {
    this.drag = null;
    if (this.held) {
      this.held = null;
      this.place();
    }
  }
}
