import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createLongPress } from './long-press';

describe('createLongPress', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  const make = () => ({
    hold: createLongPress({ distance: 10 }),
    onHold: vi.fn<() => boolean | void>(),
  });

  it('is held after 500 ms in place, and says so once on release', () => {
    const { hold, onHold } = make();
    hold.press(1, { x: 5, y: 5 }, onHold);
    hold.move(1, { x: 15, y: 5 });
    vi.advanceTimersByTime(499);
    expect(onHold).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onHold).toHaveBeenCalledOnce();
    hold.move(1, { x: 90, y: 5 }); // held already: it may move
    expect(hold.release(1)).toBe(true);
    expect(hold.release(1)).toBe(false);
  });

  it('is not held when lifted, moved too far or no longer waited for', () => {
    const { hold, onHold } = make();
    hold.press(1, { x: 5, y: 5 }, onHold);
    expect(hold.release(1)).toBe(false);
    hold.press(2, { x: 5, y: 5 }, onHold);
    hold.move(2, { x: 16, y: 5 });
    hold.press(3, { x: 5, y: 5 }, onHold);
    hold.stopWaiting();
    vi.advanceTimersByTime(1000);
    expect(onHold).not.toHaveBeenCalled();
    expect(hold.release(2)).toBe(false);
  });

  it('leaves the press alone when nothing wanted it', () => {
    const { hold } = make();
    hold.press(1, { x: 5, y: 5 }, () => false);
    vi.advanceTimersByTime(500);
    expect(hold.release(1)).toBe(false);
  });

  it('keeps fingers apart, and tells when cancelling whether one was held', () => {
    const { hold, onHold } = make();
    hold.press(1, { x: 5, y: 5 }, onHold);
    vi.advanceTimersByTime(500);
    hold.press(2, { x: 50, y: 5 }, onHold);
    hold.stopWaiting();
    expect(hold.release(2)).toBe(false);
    expect(hold.cancel()).toBe(true);
    expect(hold.cancel()).toBe(false);
  });
});
