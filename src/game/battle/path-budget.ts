import type { SearchBudget } from '~/engine/grid/pathfinding';

/**
 * Length of one battle frame of the original at normal game speed, in
 * seconds. The frame loop (FUN_0044f530) waits until 1000 / (10 + 0.206 *
 * slider) ms have passed (FUN_00421320), the slider running 0..97: 10 frames
 * a second at the slowest, 30 at the fastest and about 20 in the middle.
 */
export const FRAME_SECONDS = 0.05;

/**
 * Pathfinding steps all units share per battle frame. The original counts
 * every search step in 0x5e9cac, clears it each frame (FUN_0044f530), and a
 * unit that wants a path while it is above 10,000 waits (state 8) and asks
 * again a frame later (FUN_004593f0, FUN_004580e0, FUN_004571c0).
 */
export const PATH_STEPS_PER_FRAME = 10_000;

/** The search budget the battle's units share, refilled as game time passes. */
export interface PathBudget extends SearchBudget {
  /**
   * Adds the steps `dt` seconds of game time are worth, at
   * `PATH_STEPS_PER_FRAME` per original frame, up to one frame's worth. A
   * search may overspend what was left; the debt is paid off first.
   */
  refill(dt: number): void;
}

export function createPathBudget(): PathBudget {
  return {
    left: PATH_STEPS_PER_FRAME,
    refill(dt) {
      this.left = Math.min(
        PATH_STEPS_PER_FRAME,
        this.left + (PATH_STEPS_PER_FRAME * dt) / FRAME_SECONDS
      );
    },
  };
}
