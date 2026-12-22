import { describe, expect, it } from 'vitest';

import { walkBack } from './walk-back';

describe('walkBack', () => {
  const from = { x: 10, y: 10 };

  it('keeps an open goal', () => {
    expect(walkBack(from, { x: 20, y: 14 }, () => true)).toEqual({
      x: 20,
      y: 14,
    });
  });

  it('comes back diagonally first, then straight, to the first open cell', () => {
    const seen: string[] = [];
    const to = walkBack(from, { x: 16, y: 13 }, (c) => {
      seen.push(`${c.x},${c.y}`);
      return c.x <= 12;
    });
    expect(seen).toEqual(['16,13', '15,12', '14,11', '13,10', '12,10']);
    expect(to).toEqual({ x: 12, y: 10 });
  });

  it('finds nothing when the way back is blocked up to the start, or the goal is the start', () => {
    expect(walkBack(from, { x: 7, y: 12 }, () => false)).toBeUndefined();
    expect(walkBack(from, from, () => true)).toBeUndefined();
  });
});
