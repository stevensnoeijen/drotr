import { describe, expect, it } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import { createCellGrid } from '~/engine/grid/cell-grid';
import { testUnit } from '~/test/unit-fixtures';

import {
  CELL_BLOCKED,
  CELL_GRID,
  CELL_PX,
  CELL_WALL,
  gateBlock,
  isBlocked,
  TILE_GRID,
  type CountyMap,
  type Gate,
} from '../formats/map';
import type { BattleEntity } from './entity';
import { createGates, drawnGateTiles } from './gates';
import type { StructureState } from './structures';

const px = (c: number) => c * CELL_PX + CELL_PX / 2;

/** A wall from (50, 40) to (50, 60) with a two-cell gate at (50, 50..51). */
const castleMap = (): CountyMap => {
  const grid = createCellGrid(CELL_GRID);
  for (let y = 40; y <= 60; y++) {
    grid.cells[50 * CELL_GRID + y] = CELL_BLOCKED | CELL_WALL;
  }
  return { ...grid, tiles: new Uint32Array(TILE_GRID * TILE_GRID) };
};

const gate: Gate = {
  building: 0,
  cells: [
    { x: 50, y: 50 },
    { x: 50, y: 51 },
  ],
  tiles: [{ x: 25, y: 25, index: 7 }],
};

const make = (owner: 0 | 1, state: StructureState = 0) => {
  const map = castleMap();
  const world = createWorld<BattleEntity>();
  const changes: number[] = [];
  const gates = createGates({
    map,
    world,
    found: [gate],
    stateOf: () => state,
    owner,
    onChange: (i) => changes.push(i),
  });
  return { map, world, gates, changes };
};

const onGate = { x: px(50), y: px(51) };

describe('gate hover arrows', () => {
  it('show the open arrows over our shut gate and the close arrows over it open', () => {
    const { gates } = make(0);
    expect(gates.hover(onGate, [])).toBe('open');
    gates.click(onGate, []);
    expect(gates.hover(onGate, [])).toBe('close');
  });

  it('show nothing off the gate', () => {
    expect(make(0).gates.hover({ x: px(60), y: px(51) }, [])).toBeNull();
  });

  it('show nothing with units selected', () => {
    const { gates, world } = make(0);
    const u = world.add({ ...testUnit(0, px(10), px(10)), kind: 0 });
    expect(gates.hover(onGate, [u])).toBeNull();
  });

  it('show nothing over an enemy gate', () => {
    expect(make(1).gates.hover(onGate, [])).toBeNull();
  });

  it('show nothing over a broken gate', () => {
    expect(make(0, 1).gates.hover(onGate, [])).toBeNull();
  });
});

describe('gate toggle rules', () => {
  it('refuse to shut our gate on a unit in the gateway, without a change', () => {
    const { gates, map, world, changes } = make(0);
    gates.click(onGate, []);
    changes.length = 0;
    const u = world.add({ ...testUnit(1, px(50), px(50)), kind: 0 });
    expect(gates.occupied(0)).toBe(true);
    expect(gates.click(onGate, [])).toBe(false);
    expect(gates.list[0].open).toBe(true);
    expect(isBlocked(map, 50, 50)).toBe(false);
    expect(changes).toEqual([]); // no redraw, no sound
    // Once the gateway is clear it shuts.
    u.position = { x: px(48), y: px(50) };
    expect(gates.occupied(0)).toBe(false);
    expect(gates.click(onGate, [])).toBe(true);
    expect(changes).toEqual([0]);
  });

  it('ignore the dead lying in the gateway', () => {
    const { gates, world } = make(0);
    gates.click(onGate, []);
    world.add({
      ...testUnit(0, px(50), px(51)),
      kind: 0,
      dying: 0,
    });
    expect(gates.occupied(0)).toBe(false);
    expect(gates.click(onGate, [])).toBe(true);
  });

  it('never toggle a broken gate', () => {
    const { gates, changes } = make(0, 1);
    expect(gates.click(onGate, [])).toBe(false);
    expect(gates.list[0].open).toBe(false);
    expect(changes).toEqual([]);
  });

  it('never toggle the gate of a castle we attack', () => {
    const { gates, changes } = make(1);
    expect(gates.click(onGate, [])).toBe(false);
    expect(gates.list[0].open).toBe(false);
    expect(changes).toEqual([]);
  });

  it('report each real change once, so its sound plays once', () => {
    const { gates, changes } = make(0);
    gates.set(0, true);
    gates.set(0, true);
    expect(changes).toEqual([0]);
  });
});

describe('gate tiles', () => {
  it('lay the 3x2 block below the site, shut or open, grass or stone floor', () => {
    const grass = gateBlock({ x: 4, y: 8, floor: 0 }, 10, 20, false);
    expect(grass).toEqual([
      { x: 14, y: 29, index: 0x520 },
      { x: 14, y: 30, index: 0x530 },
      { x: 15, y: 29, index: 0x521 },
      { x: 15, y: 30, index: 0x531 },
      { x: 16, y: 29, index: 0x522 },
      { x: 16, y: 30, index: 0x532 },
    ]);
    const stone = gateBlock({ x: 13, y: 22, floor: 1 }, 0, 0, true);
    expect(stone.map((t) => t.index)).toEqual([
      0x5a3, 0x5b3, 0x5a4, 0x5b4, 0x5a5, 0x5b5,
    ]);
  });

  const site = { x: 49, y: 48, floor: 0 } as const;
  const sited: Gate = {
    ...gate,
    shutTiles: gateBlock(site, 0, 0, false),
    openTiles: gateBlock(site, 0, 0, true),
  };
  /** The tiles drawn for a gate in a state, with its doors open or shut. */
  const drawn = (g: Gate, state: StructureState, open: boolean) =>
    drawnGateTiles({ ...g, state, open });

  it('draw the shut doors, then the open ones', () => {
    expect(drawn(sited, 0, false)).toEqual(sited.shutTiles);
    expect(drawn(sited, 0, true)).toEqual(sited.openTiles);
  });

  it('draw a damaged and a destroyed gate broken, the doors open or shut', () => {
    const first = (g: Gate) => (state: StructureState, open: boolean) =>
      drawn(g, state, open)[0];
    const grass = first(sited);
    expect(grass(1, false)).toEqual({ x: 49, y: 49, index: 0x550 });
    expect(grass(2, false)).toEqual({ x: 49, y: 49, index: 0x580 });
    expect(grass(1, true)).toEqual({ x: 49, y: 49, index: 0x62d });
    expect(grass(2, true)).toEqual({ x: 49, y: 49, index: 0x64d });
    const paved = { x: 49, y: 48, floor: 1 } as const;
    const stone = first({
      ...gate,
      shutTiles: gateBlock(paved, 0, 0, false),
      openTiles: gateBlock(paved, 0, 0, true),
    });
    expect(stone(1, false).index).toBe(0x553);
    expect(stone(2, false).index).toBe(0x583);
    expect(stone(1, true).index).toBe(0x62a);
    expect(stone(2, true).index).toBe(0x64a);
  });

  it("leave a gate without an EXE site to the map's tiles while shut or broken", () => {
    expect(drawn(gate, 0, false)).toEqual([]);
    expect(drawn(gate, 0, true)).toEqual(gate.tiles);
    expect(drawn(gate, 1, true)).toEqual([]);
  });
});
