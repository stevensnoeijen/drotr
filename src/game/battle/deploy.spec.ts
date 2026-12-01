import { describe, expect, it } from 'vitest';

import type { Building, CountyData, GameData } from '../data/gamedata';
import { CELL_BLOCKED, CELL_GRID, decodeMap } from '../formats/map';
import {
  defendPoint,
  entryCell,
  freeCellNear,
  inward,
  nearestEdge,
} from './deploy';

const county = (
  id: number,
  piece: CountyData['piece'],
  entries: CountyData['entries'] = {}
): CountyData => ({
  id,
  name: `c${id}`,
  map: `c${id}`,
  income: { gold: 0, material: 0, men: 0, food: 0 },
  neighbours: [],
  entries,
  camps: [],
  piece,
});

describe('entryCell', () => {
  // County 0 in the middle of the council map, county 1 east of it.
  const gd = {
    counties: [
      county(0, { dx: 100, dy: 100, y: 0, w: 20, h: 20 }, { '2': [30, 40] }),
      county(1, { dx: 200, dy: 100, y: 0, w: 20, h: 20 }),
      county(2, { dx: 100, dy: 0, y: 0, w: 20, h: 20 }),
    ],
  } as unknown as GameData;

  it('uses the EXE entry table, stored [row, col]', () => {
    expect(entryCell(gd, 0, 2)).toEqual({ x: 40, y: 30 });
  });

  it('falls back to the map edge facing the neighbour', () => {
    expect(entryCell(gd, 0, 1)).toEqual({ x: 254, y: 128 });
  });
});

describe('deployment points', () => {
  it('moves a point towards the map centre', () => {
    expect(inward({ x: 0, y: 256 }, 0.5)).toEqual({ x: 64, y: 192 });
  });

  it('defends the stronghold courtyard, else the middle ground', () => {
    const keep: Building = {
      county: 0,
      kind: 2,
      style: 0,
      x: 10,
      y: 20,
      src: [0, 0, 11, 11],
    };
    const tower: Building = { ...keep, kind: 1, src: [26, 0, 28, 3] };
    expect(defendPoint([tower, keep], { x: 0, y: 0 })).toEqual({
      x: 31,
      y: 51,
    });
    expect(defendPoint([tower], { x: 0, y: 0 })).toEqual(
      inward({ x: 0, y: 0 }, 0.45)
    );
  });

  it('leaves the field by the nearest edge', () => {
    expect(nearestEdge({ x: 3, y: 100 })).toEqual({ x: 0, y: 100 });
    expect(nearestEdge({ x: 100, y: 250 })).toEqual({
      x: 100,
      y: CELL_GRID - 1,
    });
  });
});

describe('freeCellNear', () => {
  const map = decodeMap(new ArrayBuffer(0x50000));
  map.cells[10 * CELL_GRID + 10] = CELL_BLOCKED;

  it('skips blocked and taken cells', () => {
    expect(freeCellNear(map, null, 10, 10, new Set())).toEqual({ x: 9, y: 9 });
    expect(freeCellNear(map, null, 5, 5, new Set(['5,5']))).toEqual({
      x: 4,
      y: 4,
    });
  });

  it('needs the whole footprint of a large unit free', () => {
    expect(freeCellNear(map, null, 9, 9, new Set(), 2)).toEqual({ x: 8, y: 8 });
  });

  it('stays on open ground when asked', () => {
    expect(freeCellNear(map, (x) => x > 40, 5, 5, new Set())).toBeNull();
  });
});
