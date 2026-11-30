import { World } from 'miniplex';

/** A new, empty entity world. */
export const createWorld = <E extends object>(): World<E> => new World<E>();

/** One simulation pass over the world; `dt` is in seconds of game time. */
export type System<E extends object> = (world: World<E>, dt: number) => void;

/** Longest step a single frame may simulate, in seconds. */
export const MAX_STEP_SECONDS = 0.1;

/**
 * Seconds of game time for one frame: the real frame time, capped so a
 * stalled tab or a breakpoint does not make units jump, then scaled by the
 * game speed.
 */
export const frameSeconds = (
  deltaMs: number,
  speed = 1,
  maxStep = MAX_STEP_SECONDS
): number => Math.min(maxStep, Math.max(0, deltaMs) / 1000) * speed;

/** Runs a fixed list of systems in order, once per frame. */
export interface SystemLoop {
  /**
   * Simulates one frame of `deltaMs` real milliseconds at `speed` and returns
   * the game time that passed, in seconds.
   */
  step(deltaMs: number, speed?: number): number;
}

export function createSystemLoop<E extends object>(
  world: World<E>,
  systems: readonly System<E>[],
  maxStep = MAX_STEP_SECONDS
): SystemLoop {
  return {
    step(deltaMs, speed = 1) {
      const dt = frameSeconds(deltaMs, speed, maxStep);
      for (const system of systems) system(world, dt);
      return dt;
    },
  };
}
