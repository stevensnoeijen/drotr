import { describe, expect, it } from 'vitest';

import {
  cellIndex,
  createCellGrid,
  flagsAt,
  hasAnyFlag,
  inGrid,
  setFlags,
} from './cell-grid';

describe('cell grid', () => {
  it('stores cells column-major', () => {
    const grid = createCellGrid(4);
    grid.cells[1 * 4 + 2] = 0x40000;
    expect(cellIndex(grid, 1, 2)).toBe(6);
    expect(flagsAt(grid, 1, 2)).toBe(0x40000);
    expect(flagsAt(grid, 2, 1)).toBe(0);
  });

  it('reads no flags outside the grid', () => {
    const grid = createCellGrid(2, new Uint32Array(4).fill(0xffffffff));
    expect(inGrid(grid, -1, 0)).toBe(false);
    expect(inGrid(grid, 0, 2)).toBe(false);
    expect(flagsAt(grid, 2, 0)).toBe(0);
    expect(hasAnyFlag(grid, -1, -1, 1)).toBe(false);
  });

  it('sets and clears single bits without touching the others', () => {
    const grid = createCellGrid(2);
    setFlags(grid, 1, 1, 0x80000 | 0x40000, true);
    setFlags(grid, 1, 1, 0x40000, false);
    expect(flagsAt(grid, 1, 1)).toBe(0x80000);
    expect(hasAnyFlag(grid, 1, 1, 0x40000)).toBe(false);
    expect(hasAnyFlag(grid, 1, 1, 0xc0000)).toBe(true);
    setFlags(grid, 5, 5, 1, true); // ignored
    expect(Array.from(grid.cells)).toEqual([0, 0, 0, 0x80000]);
  });

  it('keeps the high bit of a flag word unsigned', () => {
    const grid = createCellGrid(1);
    setFlags(grid, 0, 0, 0x80000000, true);
    expect(flagsAt(grid, 0, 0)).toBe(0x80000000);
    setFlags(grid, 0, 0, 0x80000000, false);
    expect(flagsAt(grid, 0, 0)).toBe(0);
  });

  it('rejects a cell block of the wrong size', () => {
    expect(() => createCellGrid(3, new Uint32Array(8))).toThrow(RangeError);
  });
});
