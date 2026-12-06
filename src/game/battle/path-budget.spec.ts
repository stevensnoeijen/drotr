import { describe, expect, it } from 'vitest';

import { createPathBudget, PATH_STEPS_PER_FRAME } from './path-budget';
import { FRAME_SECONDS } from './unit-rules';

describe('path budget', () => {
  it('starts with one frame of search steps', () => {
    expect(createPathBudget().left).toBe(PATH_STEPS_PER_FRAME);
  });

  it('refills at one frame of steps per original frame, up to one frame', () => {
    const b = createPathBudget();
    b.left = 0;
    b.refill(FRAME_SECONDS / 2);
    expect(b.left).toBe(PATH_STEPS_PER_FRAME / 2);
    b.refill(FRAME_SECONDS * 5);
    expect(b.left).toBe(PATH_STEPS_PER_FRAME);
  });

  it('pays off an overspent search before new ones may start', () => {
    const b = createPathBudget();
    b.left = -PATH_STEPS_PER_FRAME;
    b.refill(FRAME_SECONDS);
    expect(b.left).toBe(0);
    b.refill(FRAME_SECONDS / 10);
    expect(b.left).toBeGreaterThan(0);
  });
});
