import { describe, expect, it } from 'vitest';

import {
  canSearch,
  findPath,
  nearestPassable,
  nearestReachable,
} from './pathfinding';

describe('findPath', () => {
  const wall = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < 10 && y < 10 && !(x === 5 && y < 8);

  it('routes around a wall', () => {
    const p = findPath(wall, 10, { x: 0, y: 0 }, { x: 9, y: 0 })!;
    expect(p.at(-1)).toEqual({ x: 9, y: 0 });
    expect(p.every((c) => wall(c.x, c.y))).toBe(true);
    expect(p.some((c) => c.y >= 8)).toBe(true);
  });

  it('retargets a blocked goal to the nearest free cell', () => {
    const p = findPath(wall, 10, { x: 0, y: 0 }, { x: 5, y: 0 })!;
    expect(wall(p.at(-1)!.x, p.at(-1)!.y)).toBe(true);
  });

  it('searches a full 256x256 grid around a long wall', () => {
    const big = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < 256 && y < 256 && !(x === 128 && y < 250);
    const p = findPath(big, 256, { x: 10, y: 10 }, { x: 240, y: 10 })!;
    expect(p.at(-1)).toEqual({ x: 240, y: 10 });
    expect(p.every((c) => big(c.x, c.y))).toBe(true);
  });

  it('enters a tower through a diagonal doorway cell', () => {
    // Walls at (1,0) and (0,1) leave the tower cell (1,1) reachable only
    // diagonally through the doorway.
    const pass = (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x < 4 &&
      y < 4 &&
      !(
        (x === 1 && y === 0) ||
        (x === 0 && y === 1) ||
        (x >= 2 && y <= 1) ||
        (x <= 1 && y >= 2)
      );
    expect(findPath(pass, 4, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
    expect(
      findPath(
        pass,
        4,
        { x: 0, y: 0 },
        { x: 1, y: 1 },
        undefined,
        (x, y) => x === 1 && y === 1
      )
    ).toEqual([{ x: 1, y: 1 }]);
  });

  it('returns null when nothing is reachable', () => {
    const boxed = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < 10 && y < 10 && x !== 5;
    expect(findPath(boxed, 10, { x: 0, y: 0 }, { x: 8, y: 0 })).toBeNull();
  });

  it('gives up once the node budget is spent', () => {
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 64 && y < 64;
    expect(findPath(open, 64, { x: 0, y: 0 }, { x: 63, y: 63 }, 10)).toBeNull();
    expect(findPath(open, 64, { x: 0, y: 0 }, { x: 63, y: 63 })).toHaveLength(
      63
    );
  });

  it('takes a diagonal (23) over two straight steps (32)', () => {
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 8 && y < 8;
    expect(findPath(open, 8, { x: 0, y: 0 }, { x: 3, y: 3 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 2 },
      { x: 3, y: 3 },
    ]);
  });

  it('heads for the goal greedily on the Manhattan x 16 estimate', () => {
    // A straight run on open ground expands only the cells on the way.
    const open = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < 256 && y < 256;
    const budget = { left: 1000 };
    expect(
      findPath(
        open,
        256,
        { x: 0, y: 0 },
        { x: 200, y: 0 },
        undefined,
        undefined,
        budget
      )
    ).toHaveLength(200);
    expect(1000 - budget.left).toBe(201);
  });

  it('spends the cells it expands from a shared budget, also when it fails', () => {
    const budget = { left: 50 };
    const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 64 && y < 64;
    findPath(
      open,
      64,
      { x: 0, y: 0 },
      { x: 5, y: 0 },
      undefined,
      undefined,
      budget
    );
    expect(budget.left).toBe(44);
    // Walled off: it searches until its own cap and still pays for it.
    const cut = (x: number, y: number) => open(x, y) && x !== 10;
    expect(
      findPath(
        cut,
        64,
        { x: 0, y: 0 },
        { x: 63, y: 63 },
        100,
        undefined,
        budget
      )
    ).toBeNull();
    expect(budget.left).toBe(-56);
    expect(canSearch(budget)).toBe(false);
    expect(canSearch(undefined)).toBe(true);
  });

  it('returns an empty path when already at the goal', () => {
    expect(findPath(wall, 10, { x: 1, y: 1 }, { x: 1, y: 1 })).toEqual([]);
  });
});

describe('nearestPassable', () => {
  it('spirals out to the closest free cell', () => {
    const onlyAt = (x: number, y: number) => x === 3 && y === 1;
    expect(nearestPassable(onlyAt, { x: 1, y: 1 })).toEqual({ x: 3, y: 1 });
    expect(nearestPassable(onlyAt, { x: 1, y: 1 }, 1)).toBeNull();
  });
});

describe('nearestReachable', () => {
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < 64 && y < 64;

  it('finds the closest cell that will do, the start itself included', () => {
    const start = { x: 5, y: 5 };
    expect(nearestReachable(open, 64, start, (x) => x >= 9)).toEqual({
      x: 9,
      y: 5,
    });
    expect(nearestReachable(open, 64, start, (x) => x >= 5)).toEqual(start);
  });

  it('only offers cells that can be walked to', () => {
    const cut = (x: number, y: number) => open(x, y) && x !== 10;
    const start = { x: 5, y: 5 };
    expect(nearestReachable(cut, 64, start, (x) => x > 10)).toBeNull();
    const gap = (x: number, y: number) => open(x, y) && (x !== 10 || y === 60);
    expect(nearestReachable(gap, 64, start, (x) => x > 10)!.x).toBe(11);
  });

  it('gives up at the node cap and pays for the cells it looked at', () => {
    const budget = { left: 50 };
    expect(
      nearestReachable(
        open,
        64,
        { x: 0, y: 0 },
        (x) => x === 60,
        40,
        undefined,
        budget
      )
    ).toBeNull();
    expect(budget.left).toBe(10);
  });
});
