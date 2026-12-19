import { describe, expect, it, vi } from 'vitest';

import {
  createEndCountdown,
  END_FRAMES,
  END_SECONDS,
  winnerOf,
} from './end-countdown';

describe('the wait before a battle ends', () => {
  it('is 50 battle frames of 0.05 s (FUN_004543e0 sets 0x32)', () => {
    expect(END_FRAMES).toBe(50);
    expect(END_SECONDS).toBeCloseTo(2.5);
  });

  it('ends the battle once 2.5 s of game time have run', () => {
    const onEnd = vi.fn();
    const c = createEndCountdown<string>(onEnd);
    c.tick(10); // nothing to count yet
    c.start('won');
    for (let i = 0; i < 4; i++) c.tick(0.5);
    expect(onEnd).not.toHaveBeenCalled();
    c.tick(0.5);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith('won');
    c.tick(10);
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it('keeps the first result when a side falls again', () => {
    const onEnd = vi.fn();
    const c = createEndCountdown<string>(onEnd);
    c.start('first');
    c.tick(2);
    c.start('second');
    c.tick(0.5);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith('first');
  });

  it('waits while no game time passes, as behind the main menu', () => {
    const onEnd = vi.fn();
    const c = createEndCountdown<string>(onEnd);
    c.start('won');
    c.tick(2);
    // Esc to the main menu: the battle stands still, however long the menu is open.
    expect(onEnd).not.toHaveBeenCalled();
    // Continue: the frames start over (FUN_0044a4e0 runs the end check again).
    c.restart();
    c.tick(2);
    expect(onEnd).not.toHaveBeenCalled();
    c.tick(0.5);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith('won');
  });

  it('has nothing to start over before a side is gone', () => {
    const onEnd = vi.fn();
    const c = createEndCountdown<string>(onEnd);
    c.restart();
    c.tick(10);
    expect(onEnd).not.toHaveBeenCalled();
  });
});

describe('the end check', () => {
  it('ends a battle once a side has no living unit left', () => {
    expect(winnerOf({ player: 3, enemy: 2 })).toBeUndefined();
    expect(winnerOf({ player: 3, enemy: 0 })).toBe(0);
    expect(winnerOf({ player: 0, enemy: 2 })).toBe(1);
  });

  it('never ends a visit, which has no enemies (FUN_004543e0 returns while the visit flag is set)', () => {
    expect(winnerOf({ player: 3, enemy: 0 }, true)).toBeUndefined();
    expect(winnerOf({ player: 0, enemy: 0 }, true)).toBeUndefined();
  });
});
