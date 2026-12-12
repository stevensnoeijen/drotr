import { describe, expect, it } from 'vitest';

import { teamFlag } from './team-flag';

describe('teamFlag', () => {
  it('gives catapults and cannons a flag of their side', () => {
    for (const type of [6, 7]) {
      const ours = teamFlag({ type, side: 0 })!;
      const theirs = teamFlag({ type, side: 1 })!;
      expect(ours.rect).toEqual({ x: 0xa0, y: 0x1018, w: 7, h: 11 });
      expect(theirs.rect).toEqual({ x: 0xa7, y: 0x1018, w: 7, h: 11 });
    }
  });

  it('draws it at the top right of the 64 px frame', () => {
    const f = teamFlag({ type: 6, side: 0 })!;
    expect([f.dx, f.dy]).toEqual([47, 8]);
    expect(f.dx + f.rect.w).toBeLessThanOrEqual(64);
  });

  it('leaves team-coloured units without one', () => {
    for (const type of [0, 1, 3, 4, 5]) {
      expect(teamFlag({ type, side: 0 })).toBeUndefined();
    }
  });
});
