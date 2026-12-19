import { BATTLE_TICK_SECONDS } from './projectiles';

/**
 * Battle frames from the moment a side has no living unit left to the end of
 * the battle: FUN_004543e0 sets the countdown at 0x7a0ee4 to 0x32.
 */
export const END_FRAMES = 50;

/** The same wait in seconds of game time. */
export const END_SECONDS = END_FRAMES * BATTLE_TICK_SECONDS;

/**
 * The winner once a side has no living unit left (FUN_004543e0), or
 * undefined while both still fight. A visit to a county of ours has no end
 * check at all: FUN_004543e0 returns at once while its flag is set, so a
 * visit with no enemies goes on until the Council button or Leave.
 */
export function winnerOf(
  counts: { player: number; enemy: number },
  visit = false
): 0 | 1 | undefined {
  if (visit) return undefined;
  if (!counts.enemy) return 0;
  if (!counts.player) return 1;
  return undefined;
}

/**
 * The wait between the last unit of a side falling and the end of the
 * battle. The EXE counts it down once per battle frame (FUN_0044f530), so it
 * stands still whenever the battle does, behind the main menu included.
 * Continue re-enters the battle (FUN_0044a4e0), whose end check
 * (FUN_004543e0) sets the 50 frames again.
 */
export interface EndCountdown<R> {
  /** A side is gone: end with `result` once the frames are counted. */
  start(result: R): void;
  /** Game time passed in the running battle, in seconds. */
  tick(dt: number): void;
  /** Back from the main menu: the frames start over. */
  restart(): void;
}

export function createEndCountdown<R>(
  onEnd: (result: R) => void
): EndCountdown<R> {
  let pending: { result: R; left: number } | null = null;
  return {
    start(result) {
      pending ??= { result, left: END_SECONDS };
    },
    tick(dt) {
      if (!pending) return;
      pending.left -= dt;
      if (pending.left > 0) return;
      const { result } = pending;
      pending = null;
      onEnd(result);
    },
    restart() {
      if (pending) pending.left = END_SECONDS;
    },
  };
}
