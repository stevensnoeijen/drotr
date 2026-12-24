import type { Point } from '../grid/pathfinding';

export interface LongPressOptions {
  /** How far a finger may move, in the pixels of its positions, before its press is no longer a long one. */
  distance: number;
  /** How long (ms) a finger must stay down. */
  ms?: number;
}

/** Tells fingers that stay down in one place from taps and drags. */
export interface LongPress {
  /** Finger `id` went down at `p`. `onHold` runs once it stayed there; it may return false to leave the press a tap or drag. */
  press(id: number, p: Point, onHold: () => boolean | void): void;
  /** Finger `id` is at `p` now. */
  move(id: number, p: Point): void;
  /** Finger `id` was lifted; returns whether its press was a long one, and so is no tap. */
  release(id: number): boolean;
  /** Stops waiting for the fingers that are down; those already held stay so until their release. */
  stopWaiting(): void;
  /** Forgets all fingers; returns whether one of them was held. */
  cancel(): boolean;
}

export function createLongPress({
  distance,
  ms = 500,
}: LongPressOptions): LongPress {
  const presses = new Map<
    number,
    Point & { timer: ReturnType<typeof setTimeout>; held: boolean }
  >();
  const release = (id: number) => {
    const p = presses.get(id);
    if (!p) return false;
    clearTimeout(p.timer);
    presses.delete(id);
    return p.held;
  };
  return {
    press(id, { x, y }, onHold) {
      release(id);
      const timer = setTimeout(() => {
        // Set first: what `onHold` does may cancel this press.
        press.held = true;
        if (onHold() === false) release(id);
      }, ms);
      const press = { x, y, timer, held: false };
      presses.set(id, press);
    },
    move(id, { x, y }) {
      const p = presses.get(id);
      if (p && !p.held && Math.hypot(x - p.x, y - p.y) > distance) release(id);
    },
    release,
    stopWaiting() {
      for (const [id, p] of presses) if (!p.held) release(id);
    },
    cancel() {
      return [...presses.keys()].map(release).includes(true);
    },
  };
}
