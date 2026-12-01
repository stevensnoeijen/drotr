import { describe, expect, it } from 'vitest';

import { openGround } from './open-ground';

describe('openGround', () => {
  // A 10x10 grid split by a wall at x = 3: a 3-wide strip on the left and a
  // 6-wide field on the right, plus an isolated cell inside the wall.
  const passable = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < 10 && y < 10 && (x !== 3 || y === 5);

  it('keeps only the largest connected region', () => {
    const ground = openGround(passable, 10);
    expect(ground.onMain(5, 5)).toBe(true);
    expect(ground.onMain(0, 0)).toBe(true); // joined through the gap at (3, 5)
    expect(ground.onMain(3, 0)).toBe(false);
  });

  it('treats diagonal neighbours as separate regions', () => {
    const diagonal = (x: number, y: number) =>
      (x === 0 && y === 0) || (x === 1 && y === 1) || (x === 1 && y === 2);
    const ground = openGround(diagonal, 4);
    expect(ground.onMain(1, 1)).toBe(true);
    expect(ground.onMain(0, 0)).toBe(false);
  });

  it('moves a point onto the main region', () => {
    const split = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < 10 && y < 10 && x !== 3;
    const ground = openGround(split, 10);
    expect(ground.onMain(1, 1)).toBe(false);
    expect(ground.near({ x: 1, y: 1 })).toEqual({ x: 4, y: 0 });
    expect(ground.near({ x: 6, y: 6 })).toEqual({ x: 6, y: 6 });
  });

  it('copes with a grid that has no open ground', () => {
    const ground = openGround(() => false, 4);
    expect(ground.onMain(0, 0)).toBe(false);
    expect(ground.near({ x: 2, y: 2 })).toEqual({ x: 2, y: 2 });
  });
});
