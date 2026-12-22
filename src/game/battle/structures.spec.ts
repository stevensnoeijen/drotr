import { describe, expect, it, vi } from 'vitest';

import { flagsAt } from '~/engine/grid/cell-grid';
import type { BuildingDamage } from '~/game/campaign/state';
import type { Building } from '~/game/data/gamedata';
import {
  architectures,
  buildingMap,
  buildingOf,
  countyWith,
} from '~/test/building-map';

import {
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_GRID,
  CELL_HOUSE_WALL,
  CELL_STOPS_SHOT,
  isBlocked,
  tileAt,
  type CountyMap,
} from '../formats/map';
import { structureTiles } from '../formats/structure-tiles';
import {
  createStructures,
  DAMAGED_HP,
  gateHealthPercent,
  healthPercent,
  STRUCTURE_HP,
  stateOfHp,
  type StructuresOptions,
} from './structures';

/** The fortification of Fagaras: 11x11 tiles, its gate doors at row 9, columns 4..6. */
const FORT = () => buildingOf(2, 0);
/** A lone tower of 2x3 tiles. */
const TOWER = () => buildingOf(1, 0);

const setup = (
  buildings = [FORT()],
  extra: Partial<StructuresOptions> = {}
) => {
  const county = countyWith(buildings);
  const onChange = vi.fn();
  const structures = createStructures({ ...county, onChange, ...extra });
  return { ...county, structures, onChange };
};

/** A building with every wall, tower and gate tile damaged (1) or destroyed (2). */
const allAt = (b: Building, state: 1 | 2): BuildingDamage => ({
  total: 1,
  tiles: structureTiles(buildingMap(), b).map((t) => [
    t.x,
    t.y,
    state === 2 ? -1 : DAMAGED_HP,
  ]),
});

/** Whether each cell of a county tile is blocked. */
const blocked = (map: CountyMap, x: number, y: number) =>
  [0, 1, 2, 3].map((d) => isBlocked(map, 2 * x + (d & 1), 2 * y + (d >> 1)));

describe('structure tiles', () => {
  it('are the walls, towers and gates, not the open ground or the houses', () => {
    const { buildingMap } = setup();
    const at = new Set(
      structureTiles(buildingMap, FORT()).map((t) => `${t.x - 20},${t.y - 20}`)
    );
    expect(at.size).toBe(56);
    for (const t of ['1,0', '0,5', '10,5', '2,8', '4,9', '5,9']) {
      expect(at.has(t)).toBe(true);
    }
    expect(at.has('5,8')).toBe(true); // the wall over the gate, open below
    expect(at.has('5,6')).toBe(false); // courtyard
    expect(at.has('4,3')).toBe(false); // house
    expect(at.has('5,10')).toBe(false); // the path before the gate
  });

  it('never carry a house or its roof, damaged or not', () => {
    const { buildingMap } = setup();
    for (const s of architectures().filter((a) => a.kind)) {
      const tiles = structureTiles(buildingMap, buildingOf(s.kind, s.style));
      expect(tiles.length).toBeGreaterThan(0);
      for (const t of tiles) {
        for (const l of t.looks) {
          expect(l.cells.some((f) => f & 0x800000)).toBe(false);
        }
      }
    }
  });

  it('leave bridges out', () => {
    const { buildingMap } = setup();
    expect(structureTiles(buildingMap, buildingOf(0, 12))).toEqual([]);
  });
});

describe('hit points', () => {
  it('stand for intact above 180, damaged down to 1, destroyed at 0', () => {
    expect([255, 181, 180, 1, 0, -1].map(stateOfHp)).toEqual([
      0, 0, 1, 1, 2, 2,
    ]);
  });

  it('damage a wall tile, which shows so and still blocks', () => {
    const { structures, map, onChange } = setup();
    const [x, y] = [20, 25]; // left wall
    const intact = tileAt(map, x, y);
    expect(structures.state(x, y)).toBe(0);
    expect(structures.hit(x, y, STRUCTURE_HP - DAMAGED_HP - 1)).toBe('hit');
    expect(structures.state(x, y)).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    expect(structures.hit(x, y, 1)).toBe('hit');
    expect(structures.state(x, y)).toBe(1);
    expect(onChange).toHaveBeenCalledOnce();
    expect(tileAt(map, x, y)).not.toBe(intact);
    expect(blocked(map, x, y).some(Boolean)).toBe(true);
    expect(structures.changed()).toEqual([{ x, y, index: tileAt(map, x, y) }]);
    // Only that tile: the castle is part intact, part damaged.
    expect(structures.state(x, y + 1)).toBe(0);
    expect(structures.damage()).toEqual({
      0: { total: 75, tiles: [[x, y, DAMAGED_HP]] },
    });
  });

  it('destroy a wall tile, which opens and damages the tiles around it', () => {
    const { structures, map } = setup();
    expect(structures.hit(20, 25, 400)).toBe('destroyed');
    expect(structures.state(20, 25)).toBe(2);
    expect(blocked(map, 20, 25)).toEqual([false, false, false, false]);
    expect(structures.state(20, 24)).toBe(1);
    expect(structures.state(20, 26)).toBe(1);
    expect(blocked(map, 20, 24).some(Boolean)).toBe(true);
    expect(structures.state(20, 27)).toBe(0);
    // A breach is not the whole castle.
    expect(structures.damage()[0].tiles).toHaveLength(3);
    // Nothing left to hit there.
    expect(structures.hit(20, 25, 10)).toBeUndefined();
    expect(structures.hit(25, 26, 10)).toBeUndefined();
  });

  it('take the bonus of a tower from those standing on it', () => {
    const { structures, map } = setup([TOWER()]);
    const top = [41, 41] as const;
    expect(flagsAt(map, ...top) & CELL_ELEVATED).not.toBe(0);
    structures.hit(20, 20, 400);
    expect(flagsAt(map, ...top) & CELL_ELEVATED).toBe(0);
    expect(isBlocked(map, ...top)).toBe(false);
  });

  it('never change the courtyard or put a roof on it', () => {
    const { structures, map } = setup();
    const inner: [number, number][] = [];
    for (let x = 20; x < 31; x++) {
      for (let y = 20; y < 31; y++) {
        if (structures.state(x, y) === undefined) inner.push([x, y]);
      }
    }
    const look = () =>
      inner.map(([x, y]) => [tileAt(map, x, y), ...blocked(map, x, y)]);
    const before = look();
    for (let x = 20; x < 31; x++) {
      for (let y = 20; y < 31; y++) structures.hit(x, y, 100);
    }
    expect(structures.state(20, 25)).toBe(1);
    expect(look()).toEqual(before);
    for (let x = 20; x < 31; x++) {
      for (let y = 20; y < 31; y++) structures.hit(x, y, 400);
    }
    expect(structures.state(20, 25)).toBe(2);
    expect(look()).toEqual(before);
    const { tiles } = structures.damage()[0];
    expect(tiles).toHaveLength(56);
    expect(tiles.every(([, , hp]) => hp < 0)).toBe(true);
  });
});

describe('health', () => {
  it('is the hit points over 255 in whole percent, rounded down, and 0 once destroyed', () => {
    expect(
      [255, 254, 200, 181, 180, 128, 3, 2, 1, 0, -1, -500].map(healthPercent)
    ).toEqual([100, 99, 78, 70, 70, 50, 1, 0, 0, 0, 0, 0]);
  });

  it('counts a gate down from 255 to 180, where it breaks', () => {
    expect(
      [255, 254, 218, 200, 181, 180, 100, -1].map(gateHealthPercent)
    ).toEqual([100, 98, 50, 26, 1, 0, 0, 0]);
  });

  it('follows the hits on the tile under it, down to 0 once destroyed', () => {
    const { structures } = setup();
    const [x, y] = [20, 25]; // left wall
    expect(structures.health(x, y)).toEqual({ part: 'wall', percent: 100 });
    structures.hit(x, y, 55);
    expect(structures.health(x, y)?.percent).toBe(78);
    structures.hit(x, y, 199);
    expect(structures.health(x, y)?.percent).toBe(0); // 1 hit point left
    expect(structures.state(x, y)).toBe(1);
    structures.hit(x, y, 1);
    expect(structures.health(x, y)).toEqual({ part: 'wall', percent: 0 });
    // the collapse leaves its neighbours at 180
    expect(structures.health(x, y + 1)?.percent).toBe(70);
  });

  it('is undefined off the walls, towers and gates', () => {
    const { structures } = setup();
    expect(structures.health(25, 25)).toBeUndefined(); // courtyard
    expect(structures.health(24, 23)).toBeUndefined(); // house
    expect(structures.health(25, 30)).toBeUndefined(); // the path to the gate
    expect(structures.health(5, 5)).toBeUndefined(); // open land
    expect(structures.health(-1, 200)).toBeUndefined(); // off the map
  });

  it('names the doors of a gate apart from the wall over them, each with its own health', () => {
    // Fagaras' fortification: the wall over the gate is row 28, the doors row 29
    const { structures } = setup();
    for (let x = 24; x <= 26; x++) {
      expect(structures.health(x, 28)?.part).toBe('wall');
      expect(structures.health(x, 29)?.part).toBe('gate');
    }
    // The doors count down from 255 to 180, where the gate breaks.
    structures.hit(25, 29, 50);
    for (let x = 24; x <= 26; x++) {
      expect(structures.health(x, 29)?.percent).toBe(33);
      expect(structures.health(x, 28)?.percent).toBe(100);
    }
    // Damaged doors are a broken gate, drawn open: 0% while still standing.
    structures.hit(25, 29, 30);
    for (let x = 24; x <= 26; x++) {
      expect(structures.health(x, 29)).toEqual({ part: 'gate', percent: 0 });
      expect(structures.health(x, 28)?.percent).toBe(100);
    }
    // The doors broken down: the wall over them still stands, shaken only
    // around the door that was hit.
    structures.hit(24, 29, 200);
    for (let x = 24; x <= 26; x++) {
      expect(structures.health(x, 29)).toEqual({ part: 'gate', percent: 0 });
    }
    expect([24, 25, 26].map((x) => structures.health(x, 28))).toEqual([
      { part: 'wall', percent: 70 },
      { part: 'wall', percent: 70 },
      { part: 'wall', percent: 100 },
    ]);
  });

  it('names a lone tower, and the towers of a castle as its wall', () => {
    const { structures } = setup([FORT(), buildingOf(1, 0, 40, 40)]);
    for (let x = 40; x < 42; x++) {
      for (let y = 40; y < 43; y++) {
        expect(structures.health(x, y)?.part).toBe('tower');
      }
    }
    // the tower inside beside the fortification's gate
    expect(structures.health(23, 28)?.part).toBe('wall');
  });

  it('starts from the damage of earlier battles and of a save', () => {
    const fort = setup([FORT()], {
      damage: { 0: { total: 120, tiles: [[20, 25, 128]] } },
    });
    expect(fort.structures.health(20, 25)?.percent).toBe(50);
    expect(fort.structures.health(20, 26)?.percent).toBe(100);
    const ruin = setup([FORT()], {
      damage: { 0: { total: 1, tiles: [], legacy: 2 } },
    });
    expect(ruin.structures.health(20, 26)?.percent).toBe(0);
    const saved = setup([FORT()], { resume: [[20, 26, 181]] });
    expect(saved.structures.health(20, 26)?.percent).toBe(70);
  });
});

describe('damage counter', () => {
  it('adds up the whole damage of every hit, past what a tile had left', () => {
    const { structures } = setup([FORT(), TOWER()]);
    structures.hit(20, 25, 400);
    structures.hit(20, 27, 30);
    expect(structures.damage()[0].total).toBe(430);
    // nothing is left to hit on a destroyed tile, or on the courtyard
    expect(structures.hit(20, 25, 50)).toBeUndefined();
    expect(structures.hit(25, 25, 50)).toBeUndefined();
    expect(structures.counts()).toEqual({ 0: 430 });
    // a building that was never hit is left out
    expect(structures.damage()[1]).toBeUndefined();
  });

  it('strikes the middle of the wall over a gate when an end is hit, and counts that', () => {
    // Fagaras' fortification: gate site (4, 8), so the wall over the gate is
    // row 28 and the doors row 29, columns 24..26
    const { structures } = setup();
    const hp = () => structures.save().filter(([, y]) => y === 28);
    structures.hit(24, 28, 40);
    expect(hp()).toEqual([
      [24, 28, 215],
      [25, 28, 215],
    ]);
    expect(structures.damage()[0].total).toBe(80);
    // the middle is lower than the other end now: nothing more to pass on
    structures.hit(26, 28, 10);
    expect(structures.damage()[0].total).toBe(90);
    // a hit on the middle stays there
    structures.hit(25, 28, 30);
    expect(structures.damage()[0].total).toBe(120);
    expect(hp()).toContainEqual([24, 28, 215]);
    expect(hp()).toContainEqual([26, 28, 245]);
  });

  it('gives all the doors the hit points of the one hit, without counting them', () => {
    const { structures } = setup();
    structures.hit(25, 29, 40);
    expect(structures.save()).toEqual([
      [24, 29, 215],
      [25, 29, 215],
      [26, 29, 215],
    ]);
    expect(structures.damage()[0].total).toBe(40);
  });

  it('counts the middle struck down with a destroyed end, and leaves the doors standing', () => {
    const { structures } = setup();
    // The end destroyed shakes the middle to 180, which is then struck for
    // 181 to the end's -1; the doors below are only shaken.
    structures.hit(24, 28, 300);
    expect(structures.damage()[0].total).toBe(300 + 181);
    expect([24, 25, 26].map((x) => structures.state(x, 28))).toEqual([2, 2, 1]);
    expect([24, 25, 26].map((x) => structures.state(x, 29))).toEqual([1, 1, 1]);
    expect(structures.hit(25, 28, 50)).toBeUndefined();
    expect(structures.damage()[0].total).toBe(481);
  });

  it('counts only the hit itself when a door brings the doors down', () => {
    const { structures } = setup();
    structures.hit(25, 29, 400);
    expect(structures.damage()[0].total).toBe(400);
    expect([24, 25, 26].map((x) => structures.state(x, 29))).toEqual([2, 2, 2]);
    expect(structures.state(25, 28)).toBe(1);
  });
});

describe('gates', () => {
  /** The doors and the wall over them, as states. */
  const gate = (s: ReturnType<typeof setup>['structures']) =>
    [28, 29].map((y) => [24, 25, 26].map((x) => s.state(x, y)));

  it('share the damage to their doors and open once damaged', () => {
    const { structures, map, gates } = setup();
    expect(gates[0].cells.every((c) => isBlocked(map, c.x, c.y))).toBe(true);
    expect(structures.gateAt(24, 29)).toBe(0);
    expect(structures.gateAt(25, 28)).toBe(0);
    expect(structures.gateAt(23, 29)).toBeUndefined();
    structures.hit(24, 29, 40);
    structures.hit(26, 29, 34);
    expect(gates[0].cells.every((c) => isBlocked(map, c.x, c.y))).toBe(true);
    structures.hit(25, 29, 1);
    expect(gate(structures)).toEqual([
      [0, 0, 0],
      [1, 1, 1],
    ]);
    expect(gates[0].cells.some((c) => isBlocked(map, c.x, c.y))).toBe(false);
  });

  it('lose their doors as one, apart from the wall over them', () => {
    const { structures } = setup();
    structures.hit(26, 29, 400);
    expect(gate(structures)).toEqual([
      [0, 1, 1],
      [2, 2, 2],
    ]);
    // The wall beside the door that was hit is shaken; the far side is not.
    expect(structures.state(27, 29)).toBe(1);
    expect(structures.state(23, 29)).toBe(0);
  });

  it('keep their doors when the wall over them comes down', () => {
    const { structures, map, gates } = setup();
    structures.hit(26, 28, 400);
    expect(gate(structures)).toEqual([
      [1, 2, 2],
      [1, 1, 1],
    ]);
    expect(structures.hit(25, 28, 10)).toBeUndefined();
    // Shaken to damaged, the doors let units through, but still stand.
    expect(gates[0].cells.some((c) => isBlocked(map, c.x, c.y))).toBe(false);
    structures.hit(25, 29, 180);
    expect(gate(structures)[1]).toEqual([2, 2, 2]);
  });

  it('do not stand half open when a tower beside them collapses', () => {
    const { structures } = setup();
    structures.hit(27, 29, 400);
    expect(gate(structures)[1]).toEqual([1, 1, 1]);
  });

  it('of the largest castles break apart from each other', () => {
    const { structures, gates } = setup([buildingOf(3, 2)]);
    expect(gates).toHaveLength(2);
    const doors = gates.map((g) => g.shutTiles![0]);
    structures.hit(doors[0].x, doors[0].y, 400);
    expect(structures.state(doors[0].x + 2, doors[0].y)).toBe(2);
    expect(structures.state(doors[1].x, doors[1].y)).toBe(0);
  });
});

describe('state from before', () => {
  it('starts each building with the tiles and the damage of earlier battles', () => {
    const first = setup([FORT(), TOWER()]);
    first.structures.hit(20, 25, 400);
    first.structures.hit(30, 25, 100);
    first.structures.hit(26, 28, 400);
    const damage = JSON.parse(
      JSON.stringify(first.structures.damage())
    ) as ReturnType<typeof first.structures.damage>;
    const next = setup([FORT(), TOWER()], { damage });
    expect(next.map.tiles).toEqual(first.map.tiles);
    expect(next.map.cells).toEqual(first.map.cells);
    expect(next.structures.changed()).toEqual([]); // the map starts out like this
    expect(next.structures.damage()).toEqual(damage);
    next.structures.hit(30, 25, 10);
    // 400 + 100 + 400, the middle of the wall over the gate struck down for
    // 181 with the end, and 10 now
    expect(next.structures.damage()[0].total).toBe(1091);
    expect(next.structures.state(30, 25)).toBe(1);
  });

  it('starts the buildings of a save from before the counter damaged or in ruins', () => {
    const { structures, map } = setup([FORT(), buildingOf(1, 1, 60, 60)], {
      damage: {
        0: { total: 0, tiles: [], legacy: 1 },
        1: { total: 0, tiles: [], legacy: 2 },
      },
    });
    expect(structures.state(20, 25)).toBe(1);
    expect(structures.state(60, 60)).toBe(2);
    expect(blocked(map, 60, 60).some(Boolean)).toBe(false);
    expect(structures.changed()).toEqual([]);
    // half the fortification's strength, and the tower, which has none, 1
    expect(structures.counts()).toEqual({ 0: 7140, 1: 1 });
    expect(structures.damage()[0].tiles).toHaveLength(56);
    expect(structures.damage()[0].legacy).toBeUndefined();
  });

  it('puts the hit points of a saved battle back, through JSON', () => {
    const first = setup();
    first.structures.hit(20, 25, 400);
    first.structures.hit(25, 29, 90);
    first.structures.hit(30, 25, 10);
    const resume = JSON.parse(
      JSON.stringify(first.structures.save())
    ) as ReturnType<typeof first.structures.save>;
    const counts = first.structures.counts();
    const back = setup([FORT()], { resume, counts });
    expect(back.structures.save()).toEqual(first.structures.save());
    expect(back.structures.damage()).toEqual(first.structures.damage());
    expect(back.map.cells).toEqual(first.map.cells);
    expect(back.map.tiles).toEqual(first.map.tiles);
    expect(setup().structures.save()).toEqual([]);
  });

  describe.each(
    architectures()
      .filter((a) => a.kind === 2 || a.kind === 3)
      .map((a) => [a.kind, a.style] as const)
  )('kind %i style %i', (kind, style) => {
    /** The county cells that are a house wall (0x800000) in BUILDING.MAP's intact variant. */
    const houseWalls = (b: Building) => {
      const raw = new DataView(buildingMap());
      const cells: number[] = [];
      for (let x = 2 * b.src[0]; x < 2 * b.src[2]; x++) {
        for (let y = 2 * b.src[1]; y < 2 * b.src[3]; y++) {
          const at = 0x30000 + (x * CELL_GRID + y) * 4;
          if (raw.getUint32(at, true) !== CELL_HOUSE_WALL) continue;
          const cx = 2 * b.x + x - 2 * b.src[0];
          const cy = 2 * b.y + y - 2 * b.src[1];
          cells.push(cx * CELL_GRID + cy);
        }
      }
      return cells;
    };

    it.each([1, 2] as const)(
      'keeps the house walls standing in state %i',
      (state) => {
        const b = buildingOf(kind, style);
        const walls = houseWalls(b);
        const { map } = setup([b], { damage: { 0: allAt(b, state) } });
        expect(walls.length).toBeGreaterThan(0);
        for (const i of walls)
          expect(map.cells[i]).toBe(CELL_BLOCKED | CELL_STOPS_SHOT);
      }
    );

    it.each([1, 2] as const)(
      'lets units in from outside to every open cell in state %i, gates open',
      (state) => {
        const b = buildingOf(kind, style);
        const { map, gates } = setup([b], { damage: { 0: allAt(b, state) } });
        for (const g of gates) {
          for (const c of g.cells) {
            map.cells[c.x * CELL_GRID + c.y] &= ~CELL_BLOCKED;
          }
        }
        const free = (x: number, y: number) =>
          x >= 0 &&
          y >= 0 &&
          x < CELL_GRID &&
          y < CELL_GRID &&
          !isBlocked(map, x, y);
        const seen = new Uint8Array(CELL_GRID * CELL_GRID);
        const todo = [[0, 0]];
        seen[0] = 1;
        while (todo.length) {
          const [x, y] = todo.pop()!;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const nx = x + dx;
            const ny = y + dy;
            if (!free(nx, ny) || seen[nx * CELL_GRID + ny]) continue;
            seen[nx * CELL_GRID + ny] = 1;
            todo.push([nx, ny]);
          }
        }
        const shut: string[] = [];
        const w = b.src[2] - b.src[0];
        const h = b.src[3] - b.src[1];
        for (let x = 2 * b.x; x < 2 * (b.x + w); x++) {
          for (let y = 2 * b.y; y < 2 * (b.y + h); y++) {
            if (free(x, y) && !seen[x * CELL_GRID + y]) shut.push(`${x},${y}`);
          }
        }
        expect(shut).toEqual([]);
      }
    );
  });
});
