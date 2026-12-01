import { describe, expect, it } from 'vitest';

import { cursorScale } from './cursor';
import { fitScale } from './stage';

describe('fitScale', () => {
  it('fits the screen by its tighter side', () => {
    expect(fitScale(1920, 1080, 640, 480)).toBe(2.25);
    expect(fitScale(1280, 1200, 640, 480)).toBe(2);
  });

  it('never shrinks below the minimum', () => {
    expect(fitScale(320, 240, 640, 480)).toBe(1);
    expect(fitScale(320, 240, 640, 480, 0.25)).toBe(0.5);
  });
});

describe('cursorScale', () => {
  it('follows the stage scale but keeps the cursor within 128 px', () => {
    expect(cursorScale(2, 40)).toBe(2);
    expect(cursorScale(5, 40)).toBe(3.2);
    expect(cursorScale(0.5, 40)).toBe(1);
  });
});
