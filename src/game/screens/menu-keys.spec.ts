import { describe, expect, it } from 'vitest';

import { moveOf, stepDown, stepUp } from './menu-keys';

// The main menu has 7 items; Load (1) and Save (2) are greyed out until there is something to load or save
// (FUN_004209d0 and FUN_00420a40 skip them).
const NONE = (i: number) => i !== 1 && i !== 2;
const NO_SAVE = (i: number) => i !== 2;

describe('moving the selection of the menu', () => {
  it('steps down and up through the items', () => {
    expect([0, 1, 2, 3, 4, 5].map((i) => stepDown(i, 7))).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    expect([6, 5, 4, 3, 2, 1].map((i) => stepUp(i))).toEqual([
      5, 4, 3, 2, 1, 0,
    ]);
  });

  it('stops at the ends', () => {
    expect(stepDown(6, 7)).toBe(6);
    expect(stepUp(0)).toBe(0);
  });

  it('skips Load and Save while they are disabled', () => {
    expect(stepDown(0, 7, NONE)).toBe(3);
    expect(stepUp(3, NONE)).toBe(0);
    expect(stepDown(0, 7, NO_SAVE)).toBe(1);
    expect(stepDown(1, 7, NO_SAVE)).toBe(3);
    expect(stepUp(3, NO_SAVE)).toBe(1);
  });

  it('stays where it is when nothing below or above can be chosen', () => {
    expect(stepDown(5, 7, (i) => i < 5)).toBe(5);
    expect(stepUp(1, (i) => i > 1)).toBe(1);
  });

  it('reads the keys: Tab down, Shift+Tab up, Home and End to the ends', () => {
    const key = (key: string, shiftKey = false) => moveOf({ key, shiftKey });
    expect(key('ArrowDown')).toBe('down');
    expect(key('ArrowUp')).toBe('up');
    expect(key('Tab')).toBe('down');
    expect(key('Tab', true)).toBe('up');
    expect(key('Home')).toBe('first');
    expect(key('End')).toBe('last');
    expect(key('a')).toBeNull();
  });
});
