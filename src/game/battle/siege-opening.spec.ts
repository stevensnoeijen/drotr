import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { openGround } from '~/engine/grid/open-ground';
import type { Passable, Point } from '~/engine/grid/pathfinding';
import { testUnit } from '~/test/unit-fixtures';

import type { GameData, Kind } from '../data/gamedata';
import { applyBuildings, CELL_GRID, CELL_PX, decodeMap } from '../formats/map';
import { entryCell, inward } from './deploy';
import type { BattleEntity } from './entity';
import { openingGoals, openingSpot, openSiege } from './siege-opening';
import { battleTerrain, doorwayOn, passableOn } from './terrain';
import { draculaUnitRules } from './unit-rules';

const bytes = (file: string) => {
  const b = readFileSync(`public/assets/shared/${file}`);
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer;
};

/** A fortification of style 0 on tile (20, 20), 12x12 tiles in the EXE's table: its corners are cells 40 and 64. */
const FORT = { kind: 2, x: 20, y: 20, w: 12, h: 12 } as const;
const KIND_0 = { kind: 0, x: 20, y: 20, w: 9, h: 3 } as const;
const NOWHERE = { x: 0, y: 0 };

/** The straight way up column `x`, from below `y0` to `y1`. */
const wayUp = (x: number, y0: number, y1: number): Point[] =>
  Array.from({ length: y0 - y1 }, (_, i) => ({ x, y: y0 - 1 - i }));

describe('where the leader heads for (FUN_0040e820)', () => {
  it("goes just outside the castle's top left corner, else below its bottom left one", () => {
    expect(openingGoals(FORT, NOWHERE)).toEqual([
      { x: 38, y: 38 },
      { x: 40, y: 66 },
    ]);
  });

  it('goes 5 cells before the corner of a building of kind 0', () => {
    expect(openingGoals(KIND_0, NOWHERE)).toEqual([{ x: 35, y: 35 }]);
  });

  it("takes our nearest unit's x for both axes with no castle left", () => {
    expect(openingGoals(undefined, { x: 90, y: 30 })).toEqual([
      { x: 90, y: 90 },
    ]);
  });
});

describe('where the army is put down (FUN_0040e820)', () => {
  it('is the first cell on the way under 20 cells from a corner of the castle', () => {
    // The bottom corners are at y 64.
    expect(openingSpot({ x: 50, y: 150 }, wayUp(50, 150, 38), FORT)).toEqual({
      x: 50,
      y: 83,
    });
    // Past the right side, 19 cells from the corners at x 64.
    expect(openingSpot({ x: 83, y: 150 }, wayUp(83, 150, 38), FORT)).toEqual({
      x: 83,
      y: 83,
    });
  });

  it('is the end of a way that stays 20 cells off', () => {
    expect(openingSpot({ x: 84, y: 150 }, wayUp(84, 150, 38), FORT)).toEqual({
      x: 84,
      y: 38,
    });
  });

  it('is the end of the way at a building of kind 0 and with no castle', () => {
    const way = wayUp(35, 150, 35);
    for (const castle of [KIND_0, undefined]) {
      expect(openingSpot({ x: 35, y: 150 }, way, castle)).toEqual({
        x: 35,
        y: 35,
      });
    }
  });

  it('is where the leader stands when it has no way', () => {
    expect(openingSpot({ x: 50, y: 150 }, [], FORT)).toEqual({ x: 50, y: 150 });
  });
});

describe('putting the army down (FUN_0040e820)', () => {
  const unit = (kind: Kind, side: 0 | 1, x: number, y: number) => {
    const u: BattleEntity = testUnit(
      side,
      x * CELL_PX + CELL_PX / 2,
      y * CELL_PX + CELL_PX / 2
    );
    u.unit!.type = kind;
    return u;
  };
  const cell = (u: BattleEntity) => [
    Math.floor(u.position!.x / CELL_PX),
    Math.floor(u.position!.y / CELL_PX),
  ];
  const rules = draculaUnitRules({
    elevated: () => false,
    wall: () => false,
    stopsShot: () => false,
  });
  /** An open map but for the cells `blocked` holds. */
  const open =
    (blocked: (x: number, y: number) => boolean = () => false): Passable =>
    (x, y) =>
      x >= 0 && y >= 0 && x < CELL_GRID && y < CELL_GRID && !blocked(x, y);
  const swords = (n: number, x: number, y: number) =>
    Array.from({ length: n }, (_, i) => unit(0, 1, x + i, y));
  /** Nobody can walk off the cells of row 150: the army gathers round its leader. */
  const pinned = open((_, y) => y === 149 || y === 151);

  it('moves the whole army from the border to the castle, in one go', () => {
    const army = swords(12, 34, 250);
    openSiege(army, [], FORT, NOWHERE, { rules, passable: open() });
    // Straight up to (38, 83), then squares from one cell up and left of it.
    for (const u of army) {
      const [x, y] = cell(u);
      expect(Math.abs(x - 38)).toBeLessThanOrEqual(3);
      expect(Math.abs(y - 83)).toBeLessThanOrEqual(3);
      expect(u.path).toBeUndefined();
    }
    expect(new Set(army.map((u) => `${cell(u)}`)).size).toBe(12);
  });

  it('fills growing squares column by column, in unit order', () => {
    const army = swords(6, 100, 200);
    openSiege(
      army,
      [],
      undefined,
      { x: 100, y: 0 },
      {
        rules,
        passable: open(),
      }
    );
    expect(army.map(cell)).toEqual([
      [99, 99],
      [99, 100],
      [100, 99],
      [100, 100],
      [98, 98],
      [98, 99],
    ]);
  });

  it('gives units of 2x2 cells a free block, round blocked cells and ours', () => {
    const ours = unit(0, 0, 99, 99);
    const knight = unit(3, 1, 100, 200);
    const sword = unit(0, 1, 110, 200);
    openSiege(
      [sword, knight],
      [ours],
      undefined,
      { x: 100, y: 0 },
      {
        rules,
        passable: open((x, y) => x === 101 && y === 101),
      }
    );
    // (99, 99) is ours, and a block on (99, 100) or (100, 100) is not free.
    expect(cell(sword)).toEqual([99, 100]);
    expect(cell(knight)).toEqual([100, 99]);
    expect(cell(ours)).toEqual([99, 99]);
  });

  it('leaves the cells of units still to be moved, but not its own', () => {
    // The leader finds no way and both gather round it.
    const passable = open((x, y) => y !== 150 || x < 60 || x > 62);
    const first = unit(0, 1, 60, 150);
    const second = unit(0, 1, 61, 150);
    openSiege([first, second], [], FORT, NOWHERE, { rules, passable });
    expect([first, second].map(cell)).toEqual([
      [60, 150],
      [61, 150],
    ]);
  });

  it('goes below the castle when no way leads to its top left corner', () => {
    const army = [unit(0, 1, 40, 150)];
    // A wall round (38, 38).
    const passable = open(
      (x, y) => Math.max(Math.abs(x - 38), Math.abs(y - 38)) === 1
    );
    openSiege(army, [], FORT, NOWHERE, { rules, passable });
    expect(cell(army[0])).toEqual([39, 82]);
  });

  it('gathers round its leader when no way leads to the castle', () => {
    const army = swords(3, 60, 150);
    openSiege(army, [], FORT, NOWHERE, { rules, passable: pinned });
    for (const u of army) expect(cell(u)[1]).not.toBe(149);
    expect(cell(army[0])).toEqual([59, 150]);
  });

  it('never uses the outermost cells of the map', () => {
    const army = swords(4, 100, 200);
    openSiege(
      army,
      [],
      undefined,
      { x: 0, y: 0 },
      {
        rules,
        passable: open(),
      }
    );
    for (const u of army) expect(Math.min(...cell(u))).toBeGreaterThan(0);
  });

  it.each([
    ['Brasov', 1],
    ['Cuerta', 2],
    ['Sibiu', 9],
  ])('brings an army from %s to the castle of Fagaras', (_, from) => {
    const FAGARAS = 3;
    const gd = JSON.parse(
      readFileSync('public/assets/shared/gamedata.json', 'utf8')
    ) as GameData;
    const buildings = gd.buildings.filter((b) => b.county === FAGARAS);
    const map = applyBuildings(
      decodeMap(bytes('maps/fagaras.map')),
      bytes('maps/building.map'),
      buildings
    );
    const passable = passableOn(map);
    // Where the battle puts them: on open ground near the entry cell.
    const at = openGround(passable).near(
      inward(entryCell(gd, FAGARAS, from), 0.08)
    );
    const army = swords(8, at.x, at.y);
    const fort = buildings.find((b) => b.kind === 2)!;
    openSiege(army, [], { ...fort, w: 12, h: 12 }, NOWHERE, {
      rules: draculaUnitRules(battleTerrain(map)),
      passable,
      doorway: doorwayOn(map),
    });
    const corners = [0, 24].flatMap((dx) =>
      [0, 24].map((dy) => [2 * fort.x + dx, 2 * fort.y + dy])
    );
    for (const u of army) {
      const [x, y] = cell(u);
      expect(passable(x, y)).toBe(true);
      const off = corners.map(([cx, cy]) =>
        Math.max(Math.abs(cx - x), Math.abs(cy - y))
      );
      expect(Math.min(...off)).toBeLessThan(25);
      expect(Math.min(...off)).toBeGreaterThan(14);
    }
  });
});
