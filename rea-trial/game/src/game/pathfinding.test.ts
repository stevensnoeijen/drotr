import { describe, expect, it } from 'vitest';
import { findPath } from './pathfinding';

describe('findPath', () => {
  const wall = (x: number, y: number) => x >= 0 && y >= 0 && x < 10 && y < 10 && !(x === 5 && y < 8);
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
    const big = (x: number, y: number) => x >= 0 && y >= 0 && x < 256 && y < 256 && !(x === 128 && y < 250);
    const p = findPath(big, 256, { x: 10, y: 10 }, { x: 240, y: 10 })!;
    expect(p.at(-1)).toEqual({ x: 240, y: 10 }); expect(p.every((c) => big(c.x, c.y))).toBe(true);
  });
  it('enters a tower through a diagonal doorway cell', () => {
    // walls at (1,0) and (0,1) leave the tower cell (1,1) reachable only diagonally through the doorway
    const pass = (x: number, y: number) => x >= 0 && y >= 0 && x < 4 && y < 4 && !((x === 1 && y === 0) || (x === 0 && y === 1) || (x >= 2 && y <= 1) || (x <= 1 && y >= 2));
    expect(findPath(pass, 4, { x: 0, y: 0 }, { x: 1, y: 1 })).toBeNull();
    expect(findPath(pass, 4, { x: 0, y: 0 }, { x: 1, y: 1 }, undefined, (x, y) => x === 1 && y === 1)).toEqual([{ x: 1, y: 1 }]);
  });
  it('returns null when nothing is reachable', () => {
    const boxed = (x: number, y: number) => x >= 0 && y >= 0 && x < 10 && y < 10 && x !== 5;
    expect(findPath(boxed, 10, { x: 0, y: 0 }, { x: 8, y: 0 })).toBeNull();
  });
});
