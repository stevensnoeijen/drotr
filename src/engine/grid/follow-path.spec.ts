import { describe, expect, it, vi } from 'vitest';

import { followPath } from './follow-path';
import type { Point } from './pathfinding';

const open = () => true;
const line = (from: number, to: number, y: number): Point[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y }));

describe('followPath', () => {
  it('walks the leader path beside it, keeping the distance between them', () => {
    const leader = [
      { x: 6, y: 5 },
      { x: 7, y: 6 },
      { x: 8, y: 6 },
    ];
    const rejoin = vi.fn(() => null);
    const path = followPath(
      { x: 5, y: 7 },
      { x: 5, y: 5 },
      leader,
      open,
      20,
      rejoin
    );
    expect(path).toEqual([
      { x: 6, y: 7 },
      { x: 7, y: 8 },
      { x: 8, y: 8 },
    ]);
    expect(rejoin).not.toHaveBeenCalled();
  });

  it('stands still when the leader is there already', () => {
    expect(
      followPath({ x: 1, y: 1 }, { x: 2, y: 2 }, [], open, 20, () => null)
    ).toEqual([]);
  });

  it('finds its own way from the last free cell to its place when the shifted path is blocked', () => {
    const wall = (x: number, y: number) => !(x === 8 && y === 3);
    const rejoin = vi.fn((from: Point, to: Point) => [
      { x: from.x, y: from.y + 1 },
      to,
    ]);
    const path = followPath(
      { x: 5, y: 3 },
      { x: 5, y: 5 },
      line(6, 10, 5),
      wall,
      20,
      rejoin
    );
    expect(rejoin).toHaveBeenCalledWith({ x: 7, y: 3 }, { x: 10, y: 3 });
    expect(path).toEqual([
      { x: 6, y: 3 },
      { x: 7, y: 3 },
      { x: 7, y: 4 },
      { x: 10, y: 3 },
    ]);
  });

  it('rejoins from its own cell when the first step is off the grid', () => {
    const rejoin = vi.fn(() => [{ x: 0, y: 1 }]);
    const path = followPath(
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      [{ x: 0, y: 0 }],
      open,
      20,
      rejoin
    );
    expect(rejoin).toHaveBeenCalledWith({ x: 0, y: 0 }, { x: -1, y: 0 });
    expect(path).toEqual([{ x: 0, y: 1 }]);
  });

  it('walks the part it has when there is no way on', () => {
    const blocked = (x: number) => x < 8;
    const path = followPath(
      { x: 5, y: 3 },
      { x: 5, y: 5 },
      line(6, 10, 5),
      blocked,
      20,
      () => null
    );
    expect(path).toEqual(line(6, 7, 3));
  });
});
