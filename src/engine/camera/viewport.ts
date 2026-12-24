import type { Point } from '../grid/pathfinding';

/** Where the camera looks: the world is drawn at `(x, y)` in view pixels, scaled by `scale`. */
export interface CameraState {
  x: number;
  y: number;
  scale: number;
}

/** Anything with a position and a uniform scale, e.g. a Pixi container. */
export interface Transformable {
  position: { set(x: number, y: number): void };
  scale: { set(s: number): void };
}

export interface ViewportOptions {
  /** Size of the world in world pixels. */
  worldWidth: number;
  worldHeight: number;
  /** Size of the area the viewport fills, in view pixels; read on every clamp. */
  viewSize: () => { width: number; height: number };
  minScale?: number;
  maxScale?: number;
}

/**
 * A 2D camera over a rectangular world: pan, zoom about a point, and clamp so
 * the view never leaves the world. Coordinates are view pixels (relative to
 * the top-left of the area the viewport fills) or world pixels.
 */
export class Viewport implements CameraState {
  x = 0;
  y = 0;
  scale = 1;
  readonly minScale: number;
  readonly maxScale: number;

  constructor(private readonly opts: ViewportOptions) {
    this.minScale = opts.minScale ?? 0.35;
    this.maxScale = opts.maxScale ?? 3;
  }

  /** World pixel under a view pixel. */
  toWorld(p: Point): Point {
    return { x: (p.x - this.x) / this.scale, y: (p.y - this.y) / this.scale };
  }

  /** View pixel of a world pixel. */
  toView(p: Point): Point {
    return { x: this.x + p.x * this.scale, y: this.y + p.y * this.scale };
  }

  /** Keeps the world covering the view; a world smaller than the view sticks to the top-left. */
  clamp(): void {
    const { width, height } = this.opts.viewSize();
    const w = this.opts.worldWidth * this.scale;
    const h = this.opts.worldHeight * this.scale;
    this.x = Math.min(0, Math.max(width - w, this.x));
    this.y = Math.min(0, Math.max(height - h, this.y));
  }

  panBy(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
    this.clamp();
  }

  /** Zooms to `scale` (within the limits), keeping the world point under view pixel `p` in place. */
  zoomAt(p: Point, scale: number): void {
    const before = this.toWorld(p);
    this.scale = Math.min(this.maxScale, Math.max(this.minScale, scale));
    this.x = p.x - before.x * this.scale;
    this.y = p.y - before.y * this.scale;
    this.clamp();
  }

  /** Centres the view on a world pixel. */
  centreOn(p: Point): void {
    const { width, height } = this.opts.viewSize();
    this.x = -p.x * this.scale + width / 2;
    this.y = -p.y * this.scale + height / 2;
    this.clamp();
  }

  /**
   * Centres on a world pixel as a starting view, and keeps it centred through
   * `keepCentred()` for as long as the camera is left alone.
   */
  startOn(p: Point): void {
    this.centreOn(p);
    this.start = { target: p, view: this.viewSizeKey(), camera: this.state() };
  }

  /**
   * Re-centres on the `startOn` point when the view changed size, but only
   * while the camera is where `startOn` left it: once the player moved or
   * zoomed it, the camera is theirs.
   */
  keepCentred(): void {
    const s = this.start;
    if (!s) return;
    const moved =
      this.x !== s.camera.x ||
      this.y !== s.camera.y ||
      this.scale !== s.camera.scale;
    if (moved) {
      this.start = null;
      return;
    }
    const key = this.viewSizeKey();
    if (key === s.view) return;
    this.centreOn(s.target);
    this.start = { target: s.target, view: key, camera: this.state() };
  }

  private start: {
    target: Point;
    view: string;
    camera: CameraState;
  } | null = null;

  private viewSizeKey(): string {
    const { width, height } = this.opts.viewSize();
    return `${width}x${height}`;
  }

  /** The world point at a fraction (0..1) of the world, e.g. a minimap click. */
  worldFromFraction(fx: number, fy: number): { x: number; y: number } {
    return fractionToWorld(fx, fy, this.opts.worldWidth, this.opts.worldHeight);
  }

  /** Centres the view on a point given as a fraction (0..1) of the world, e.g. a minimap click. */
  centreOnFraction(fx: number, fy: number): void {
    this.centreOn(this.worldFromFraction(fx, fy));
  }

  /** The world rectangle in view, in world pixels. */
  visibleWorld(): { x: number; y: number; width: number; height: number } {
    const { width, height } = this.opts.viewSize();
    return {
      x: -this.x / this.scale,
      y: -this.y / this.scale,
      width: width / this.scale,
      height: height / this.scale,
    };
  }

  state(): CameraState {
    return { x: this.x, y: this.y, scale: this.scale };
  }

  /** Restores a saved state as is (not clamped: the view may be a different size now). */
  restore(s: CameraState): void {
    this.x = s.x;
    this.y = s.y;
    this.scale = s.scale;
  }

  /** Copies the camera onto the container that holds the world. */
  apply(target: Transformable): void {
    target.position.set(this.x, this.y);
    target.scale.set(this.scale);
  }
}

/**
 * Edge scrolling speed for a mouse `d` pixels from a view edge: nothing
 * outside the `edge` band, then from 35% of `speed` at its inner side up to
 * the full `speed` at the edge itself.
 */
export const edgeScroll = (d: number, edge: number, speed: number): number =>
  d < edge ? speed * (0.35 + 0.65 * (1 - Math.max(0, d) / edge)) : 0;

/** The world point at a fraction (0..1) of a world of the given size. */
export function fractionToWorld(
  fx: number,
  fy: number,
  worldWidth: number,
  worldHeight: number
): { x: number; y: number } {
  return { x: fx * worldWidth, y: fy * worldHeight };
}
