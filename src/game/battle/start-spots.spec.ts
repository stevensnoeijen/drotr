import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { GameData, Kind } from '../data/gamedata';
import {
  applyBuildings,
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_GRID,
  decodeMap,
  type CountyMap,
} from '../formats/map';
import type { Placement } from './garrison';
import { settleStartSpots } from './start-spots';

const KNIGHT: Kind = 3;
const SWORDSMAN: Kind = 0;
const at = (kind: Kind, x: number, y: number): Placement => ({
  kind,
  side: 0,
  cell: { x, y },
  hold: false,
});
const cellsOf = (map: CountyMap) => ({
  set: (x: number, y: number, flags: number) => {
    map.cells[x * CELL_GRID + y] = flags;
  },
});
const emptyMap = () => decodeMap(new ArrayBuffer(0x50000));
const spots = (map: CountyMap, list: Placement[]) =>
  settleStartSpots(map, list).map((p) => p.cell);

describe('settleStartSpots (FUN_0044a4e0)', () => {
  it('leaves units on free cells where they are', () => {
    const map = emptyMap();
    const list = [at(SWORDSMAN, 10, 10), at(KNIGHT, 20, 20)];
    expect(spots(map, list)).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 20 },
    ]);
  });

  it('moves a knight off a tower to the first free 2x2 block of the growing squares (FUN_0044abc0)', () => {
    const map = emptyMap();
    for (const [x, y] of [
      [10, 10],
      [11, 10],
      [10, 11],
      [11, 11],
    ])
      cellsOf(map).set(x, y, CELL_ELEVATED);
    // Square 1 runs x 9..10, y 9..10: every block there holds its own (10, 10).
    // Square 2 starts at (8, 8), whose block is free.
    expect(spots(map, [at(KNIGHT, 10, 10)])).toEqual([{ x: 8, y: 8 }]);
  });

  it('moves a knight with only one cell on a wall walk', () => {
    const map = emptyMap();
    cellsOf(map).set(11, 11, CELL_ELEVATED);
    expect(spots(map, [at(KNIGHT, 10, 10)])).toEqual([{ x: 8, y: 8 }]);
  });

  it('keeps the new block clear of building insides', () => {
    const map = emptyMap();
    for (let x = 6; x < 12; x++) {
      for (let y = 6; y < 12; y++) cellsOf(map).set(x, y, CELL_ELEVATED);
    }
    const [p] = spots(map, [at(KNIGHT, 10, 10)]);
    // Square 3 runs x 7..12, y 7..12, column by column: in column 7 the
    // block at y 12 is the first clear of the inside (x, y 6..11).
    expect(p).toEqual({ x: 7, y: 12 });
  });

  it('lets a one-cell unit start on a tower', () => {
    const map = emptyMap();
    cellsOf(map).set(10, 10, CELL_ELEVATED);
    expect(spots(map, [at(SWORDSMAN, 10, 10)])).toEqual([{ x: 10, y: 10 }]);
  });

  it('moves a one-cell unit off a blocked cell to the first free cell (FUN_0044aa90)', () => {
    const map = emptyMap();
    cellsOf(map).set(10, 10, CELL_BLOCKED);
    expect(spots(map, [at(SWORDSMAN, 10, 10)])).toEqual([{ x: 9, y: 9 }]);
  });

  it('moves a knight with a cell on a blocked one', () => {
    const map = emptyMap();
    cellsOf(map).set(10, 11, CELL_BLOCKED);
    expect(spots(map, [at(KNIGHT, 10, 10)])).toEqual([{ x: 8, y: 8 }]);
  });

  it('moves the earlier of two units on one cell, around every unit already placed', () => {
    const map = emptyMap();
    const list = [
      at(SWORDSMAN, 10, 10),
      at(SWORDSMAN, 9, 9),
      at(SWORDSMAN, 10, 10),
    ];
    // (9, 9) is taken, so the first one takes (9, 10).
    expect(spots(map, list)).toEqual([
      { x: 9, y: 10 },
      { x: 9, y: 9 },
      { x: 10, y: 10 },
    ]);
  });

  it('moves a knight off cells another unit holds', () => {
    const map = emptyMap();
    const list = [at(KNIGHT, 10, 10), at(SWORDSMAN, 11, 11)];
    expect(spots(map, list)).toEqual([
      { x: 8, y: 8 },
      { x: 11, y: 11 },
    ]);
  });

  it('keeps the placements it was given unchanged', () => {
    const map = emptyMap();
    cellsOf(map).set(10, 10, CELL_BLOCKED);
    const list = [at(SWORDSMAN, 10, 10)];
    settleStartSpots(map, list);
    expect(list[0].cell).toEqual({ x: 10, y: 10 });
  });
});

describe('settleStartSpots on Fagaras', () => {
  const read = (file: string) => {
    const b = readFileSync(file);
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  const gd = JSON.parse(
    readFileSync('public/assets/shared/gamedata.json', 'utf8')
  ) as GameData;
  const map = applyBuildings(
    decodeMap(read('public/assets/shared/maps/fagaras.map')),
    read('public/assets/shared/maps/building.map'),
    gd.buildings.filter((b) => b.county === 3)
  );
  const elevated = (x: number, y: number) =>
    (map.cells[x * CELL_GRID + y] & CELL_ELEVATED) !== 0;
  // The first 2x2 block of tower inside or wall walk on the map.
  let block: { x: number; y: number } | undefined;
  for (let x = 0; x < CELL_GRID - 1 && !block; x++) {
    for (let y = 0; y < CELL_GRID - 1 && !block; y++) {
      if (
        elevated(x, y) &&
        elevated(x + 1, y) &&
        elevated(x, y + 1) &&
        elevated(x + 1, y + 1)
      ) {
        block = { x, y };
      }
    }
  }

  it('takes knights off the castle and leaves swordsmen on it', () => {
    expect(block).toBeDefined();
    const [knight, swordsman] = settleStartSpots(map, [
      at(KNIGHT, block!.x, block!.y),
      at(SWORDSMAN, block!.x, block!.y + 1),
    ]);
    expect(swordsman.cell).toEqual({ x: block!.x, y: block!.y + 1 });
    const { x, y } = knight.cell;
    expect(knight.cell).not.toEqual(block);
    for (const [cx, cy] of [
      [x, y],
      [x + 1, y],
      [x, y + 1],
      [x + 1, y + 1],
    ]) {
      expect(elevated(cx, cy)).toBe(false);
      expect(map.cells[cx * CELL_GRID + cy] & CELL_BLOCKED).toBe(0);
    }
  });
});
