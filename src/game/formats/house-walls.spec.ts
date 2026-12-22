import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { createCellGrid } from '~/engine/grid/cell-grid';
import { openGround } from '~/engine/grid/open-ground';
import { findPath } from '~/engine/grid/pathfinding';
import { shotBlocked } from '~/engine/units/rules';
import { testUnit } from '~/test/unit-fixtures';

import type { Building, GameData } from '../data/gamedata';
import { freeCellNear } from '../battle/deploy';
import { battleTerrain } from '../battle/terrain';
import { draculaUnitRules } from '../battle/unit-rules';
import { housesOf } from './houses';
import {
  applyBuildings,
  CELL_BLOCKED,
  CELL_GRID,
  CELL_PX,
  CELL_HOUSE_WALL,
  CELL_OUTSIDE,
  CELL_STOPS_SHOT,
  CELL_WALL,
  decodeMap,
  findGates,
  isBlocked,
  TILE_GRID,
  type CountyMap,
} from './map';

const file = (path: string) => {
  const b = readFileSync(path);
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer;
};
const gd = JSON.parse(
  readFileSync('public/assets/shared/gamedata.json', 'utf8')
) as GameData;
const buildingMap = file('public/assets/shared/maps/building.map');

/** A building of `kind` and `style` with its corner on county tile (20, 20). */
const castle = (kind: number, style: number): Building => ({
  county: 0,
  kind,
  style,
  x: 20,
  y: 20,
  src: gd.styles.find((s) => s.kind === kind && s.style === style)!.src,
});
const openLand = (): CountyMap => ({
  ...createCellGrid(CELL_GRID),
  tiles: new Uint32Array(TILE_GRID * TILE_GRID),
});

/** Cells of BUILDING.MAP variant 0 that hold the house wall value, inside a building's template. */
function templateHouseWalls(b: Building): number {
  const v = new DataView(buildingMap);
  let n = 0;
  for (let x = 2 * b.src[0]; x < 2 * b.src[2]; x++) {
    for (let y = 2 * b.src[1]; y < 2 * b.src[3]; y++) {
      const c = v.getUint32(0x30000 + (x * CELL_GRID + y) * 4, true);
      if (c === CELL_HOUSE_WALL) n++;
    }
  }
  return n;
}

/** The cells a castle's houses take up, per house. */
const houseCells = (b: Building) =>
  housesOf(b).map(([x0, y0, x1, y1]) => ({
    x0: 2 * (b.x + x0),
    y0: 2 * (b.y + y0),
    x1: 2 * (b.x + x1),
    y1: 2 * (b.y + y1),
  }));

/** Counts of 0x800000 cells in BUILDING.MAP per kind and style, which the EXE turns into blocked cells. */
const WALLS: [kind: number, style: number, walls: number][] = [
  [2, 0, 22],
  [2, 1, 36],
  [2, 2, 74],
  [2, 3, 22],
  [2, 4, 36],
  [2, 5, 74],
  [3, 0, 88],
  [3, 1, 185],
  [3, 2, 339],
  [3, 3, 88],
  [3, 4, 185],
  [3, 5, 339],
];

/**
 * Whether a cell is exactly what FUN_00411e90 writes for a house wall:
 * 0x1040000, blocked and stopping shots, without a wall bit.
 */
const isHouseWall = (map: CountyMap, x: number, y: number) =>
  map.cells[x * CELL_GRID + y] === (CELL_BLOCKED | CELL_STOPS_SHOT);

describe('house walls', () => {
  describe.each(WALLS)('kind %i style %i', (kind, style, walls) => {
    const b = castle(kind, style);

    it('has the wall cells counted in BUILDING.MAP', () => {
      expect(templateHouseWalls(b)).toBe(walls);
    });

    it.each([0, 1])('blocks every wall cell of variant %i', (variant) => {
      const map = applyBuildings(openLand(), buildingMap, [b], variant);
      let blocked = 0;
      for (const r of houseCells(b)) {
        for (let x = r.x0; x < r.x1; x++) {
          for (let y = r.y0; y < r.y1; y++) {
            if (isHouseWall(map, x, y)) blocked++;
            expect(map.cells[x * CELL_GRID + y] & CELL_WALL).toBe(0);
          }
        }
      }
      expect(blocked).toBe(walls);
    });

    it('leaves nothing of the raw value in the map', () => {
      for (const variant of [0, 1, 2]) {
        const map = applyBuildings(openLand(), buildingMap, [b], variant);
        expect(map.cells.some((c) => c === CELL_HOUSE_WALL)).toBe(false);
      }
    });

    it('has no houses to block in a ruin', () => {
      const map = applyBuildings(openLand(), buildingMap, [b], 2);
      for (const r of houseCells(b)) {
        for (let x = r.x0; x < r.x1; x++) {
          for (let y = r.y0; y < r.y1; y++) {
            expect(isBlocked(map, x, y)).toBe(false);
          }
        }
      }
    });

    it('gives a damaged castle the same houses as an intact one', () => {
      // BUILDING.MAP's damaged layer has the closed house, solid all over; the
      // house itself is the intact one with the roof drawn apart.
      const intact = applyBuildings(openLand(), buildingMap, [b], 0);
      const damaged = applyBuildings(openLand(), buildingMap, [b], 1);
      for (const r of houseCells(b)) {
        for (let x = r.x0; x < r.x1; x++) {
          for (let y = r.y0; y < r.y1; y++) {
            expect(damaged.cells[x * CELL_GRID + y]).toBe(
              intact.cells[x * CELL_GRID + y]
            );
          }
        }
      }
    });

    it('keeps the houses out of the gates', () => {
      const walls = new Set<number>();
      for (const r of houseCells(b)) {
        for (let x = r.x0; x < r.x1; x++) {
          for (let y = r.y0; y < r.y1; y++) walls.add(x * CELL_GRID + y);
        }
      }
      const gates = findGates(buildingMap, [b]);
      expect(gates.length).toBeGreaterThan(0);
      for (const g of gates) {
        for (const c of g.cells)
          expect(walls.has(c.x * CELL_GRID + c.y)).toBe(false);
      }
    });

    describe('with the gates open', () => {
      const map = applyBuildings(openLand(), buildingMap, [b]);
      const gates = findGates(buildingMap, [b]);
      for (const g of gates) {
        for (const c of g.cells)
          map.cells[c.x * CELL_GRID + c.y] &= ~CELL_BLOCKED;
      }
      const passable = (x: number, y: number) => !isBlocked(map, x, y);
      const ground = openGround(passable);
      const gate = gates[0].cells[0];
      const houses = houseCells(b);

      it('lets everyone walk into every house', () => {
        for (const r of houses) {
          let free = 0;
          for (let x = r.x0; x < r.x1; x++) {
            for (let y = r.y0; y < r.y1; y++) {
              if (!passable(x, y)) continue;
              free++;
              expect(ground.onMain(x, y)).toBe(true);
            }
          }
          expect(free).toBeGreaterThan(0);
        }
      });

      it('lets a 2x2 unit into every house without touching a wall', () => {
        const free2 = (x: number, y: number) =>
          [0, 1].every((a) => [0, 1].every((c) => passable(x + a, y + c)));
        const start = freeCellNear(
          map,
          ground.onMain,
          gate.x,
          gate.y,
          new Set(),
          2
        )!;
        const seen = new Set([`${start.x},${start.y}`]);
        const queue = [start];
        while (queue.length) {
          const { x, y } = queue.pop()!;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = x + dx;
            const ny = y + dy;
            const key = `${nx},${ny}`;
            if (seen.has(key) || !free2(nx, ny)) continue;
            seen.add(key);
            queue.push({ x: nx, y: ny });
          }
        }
        for (const r of houses) {
          const middle = freeCellNear(
            map,
            ground.onMain,
            (r.x0 + r.x1) >> 1,
            (r.y0 + r.y1) >> 1,
            new Set(),
            2
          )!;
          expect(middle.x).toBeGreaterThanOrEqual(r.x0);
          expect(middle.x).toBeLessThan(r.x1);
          expect(middle.y).toBeGreaterThanOrEqual(r.y0);
          expect(middle.y).toBeLessThan(r.y1);
          expect(seen.has(`${middle.x},${middle.y}`)).toBe(true);
        }
      });
    });
  });

  it('only blocks cells that belong to the building', () => {
    // A wall cell may be CELL_OUTSIDE in BUILDING.MAP only around the castle;
    // on the map the bit only comes with the house walls, where it stops shots.
    const b = castle(2, 0);
    const map = applyBuildings(openLand(), buildingMap, [b]);
    expect(
      map.cells.some(
        (c) => c & CELL_OUTSIDE && c !== (CELL_BLOCKED | CELL_STOPS_SHOT)
      )
    ).toBe(false);
  });
});

describe('the Fagaras house', () => {
  // The castle in the middle of the starting county: fortification style 0 at
  // tile (52, 39), its house at tiles [2, 2, 8, 6) with the door in the front
  // wall, two cells wide. Its walls lie on cells x 6..13, y 5..10 from the
  // castle's corner, the door on (8, 10) and (9, 10).
  const fagaras = gd.buildings.find((b) => b.county === 3 && b.kind === 2)!;
  const ox = 2 * fagaras.x;
  const oy = 2 * fagaras.y;
  const door = [
    { x: ox + 8, y: oy + 10 },
    { x: ox + 9, y: oy + 10 },
  ];
  const map = applyBuildings(
    decodeMap(file('public/assets/shared/maps/fagaras.map')),
    buildingMap,
    [fagaras]
  );
  for (const g of findGates(buildingMap, [fagaras])) {
    for (const c of g.cells) map.cells[c.x * CELL_GRID + c.y] &= ~CELL_BLOCKED;
  }
  const passable = (x: number, y: number) => !isBlocked(map, x, y);
  const inside = { x: ox + 10, y: oy + 7 };
  const inHouse = (c: { x: number; y: number }) =>
    c.x >= ox + 6 && c.x < ox + 14 && c.y >= oy + 5 && c.y < oy + 11;

  it('is walled all round except for the door', () => {
    const opening: string[] = [];
    for (let x = ox + 6; x < ox + 14; x++) {
      for (let y = oy + 5; y < oy + 11; y++) {
        const edge =
          x === ox + 6 || x === ox + 13 || y === oy + 5 || y === oy + 10;
        if (edge && passable(x, y)) opening.push(`${x - ox},${y - oy}`);
      }
    }
    expect(opening.sort()).toEqual(['8,10', '9,10']);
  });

  it('is entered through the door and not through the walls', () => {
    const start = { x: ox + 9, y: oy + 14 };
    expect(passable(start.x, start.y)).toBe(true);
    const path = findPath(passable, CELL_GRID, start, inside)!;
    expect(path).not.toBeNull();
    expect(path.every((c) => passable(c.x, c.y))).toBe(true);
    const entered = path.findIndex(inHouse);
    expect(door.some((d) => d.x === path[entered].x)).toBe(true);
    expect(path[entered].y).toBe(oy + 10);
    expect(path.slice(0, entered).some(inHouse)).toBe(false);
  });

  it('stops a shot over its wall, and not one through its door (FUN_0045a520)', () => {
    const rules = draculaUnitRules(battleTerrain(map));
    const at = (c: { x: number; y: number }, range = 0) => {
      const e = testUnit(0, c.x * CELL_PX + 10, c.y * CELL_PX + 10, {
        range,
      });
      e.unit!.type = range ? 1 : 0;
      return e;
    };
    const target = at({ x: ox + 9, y: oy + 7 });
    // Straight up the x of the door: the line comes in through the door.
    expect(shotBlocked(at({ x: ox + 9, y: oy + 14 }, 8), rules, target)).toBe(
      false
    );
    // From the side: the line crosses the east wall.
    expect(shotBlocked(at({ x: ox + 16, y: oy + 7 }, 8), rules, target)).toBe(
      true
    );
    // A swordsman has no shot to stop.
    expect(shotBlocked(at({ x: ox + 16, y: oy + 7 }), rules, target)).toBe(
      false
    );
  });

  it('shuts out a unit that stands behind a wall', () => {
    const behind = { x: ox + 12, y: oy + 12 };
    const path = findPath(passable, CELL_GRID, behind, inside)!;
    expect(path.some((c) => door.some((d) => d.x === c.x && d.y === c.y))).toBe(
      true
    );
  });
});
