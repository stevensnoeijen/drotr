import { describe, expect, it } from 'vitest';

import { armyCentre, type Placement } from './garrison';

const at = (x: number, y: number, side: 0 | 1, hold = false): Placement => ({
  kind: 0,
  side,
  cell: { x, y },
  hold,
});

describe('armyCentre', () => {
  it('is the middle of the side, ignoring the other side', () => {
    const placements = [at(10, 10, 0), at(14, 12, 0), at(90, 90, 1)];
    expect(armyCentre(placements, 0)).toEqual({ x: 12, y: 11 });
  });

  it('leaves out units holding a post when the side has others', () => {
    const placements = [at(10, 10, 0), at(50, 50, 0, true)];
    expect(armyCentre(placements, 0)).toEqual({ x: 10, y: 10 });
  });

  it('uses the posts when they are all the side has', () => {
    expect(armyCentre([at(4, 6, 0, true)], 0)).toEqual({ x: 4, y: 6 });
  });

  it('is undefined for a side with no units', () => {
    expect(armyCentre([at(1, 1, 1)], 0)).toBeUndefined();
  });
});
