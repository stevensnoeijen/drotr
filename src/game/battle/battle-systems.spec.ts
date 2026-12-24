import { describe, expect, it, vi } from 'vitest';

import { createCellGrid } from '~/engine/grid/cell-grid';
import { createWorld } from '~/engine/ecs/world';
import { Fog, FogGrid } from '~/engine/grid/fog';
import { openGround } from '~/engine/grid/open-ground';
import type { Passable } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';
import { movementSystem, type UnitEvent } from '~/engine/units/systems';
import { testUnit } from '~/test/unit-fixtures';

import { SFX } from '../audio/sounds';
import type { Building } from '../data/gamedata';
import {
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_GRID,
  CELL_PX,
  CELL_WALL,
  isBlocked,
  TILE_GRID,
  TILE_PX,
  type CountyMap,
  type Gate,
} from '../formats/map';
import { combatSound } from './battle-sounds';
import type { BattleEntity } from './entity';
import {
  garrisonArmy,
  placeArmy,
  placeDefenders,
  type Field,
} from './garrison';
import { createGates } from './gates';
import {
  applyCommand,
  orderUnits,
  queueOrder,
  runTo,
  startRoute,
} from './orders';
import { battleResult } from './outcome';
import { fleeGoal, leaveLosses } from './retreat';
import { resumedPosition, savedBlows, takeSnapshot } from './snapshot';
import {
  battleTerrain,
  doorwayOn,
  passableOn,
  revealSystem,
  exploreTiles,
  revealTiles,
} from './terrain';
import { draculaUnitRules, FRAME_SECONDS } from './unit-rules';
import { isVeteran } from './veterans';
import { startingHp } from './wounds';

/** An open county map; `flags` sets cell flags. */
const blankMap = (flags: [number, number, number][] = []): CountyMap => {
  const grid = createCellGrid(CELL_GRID);
  for (const [x, y, f] of flags) grid.cells[x * CELL_GRID + y] = f;
  return { ...grid, tiles: new Uint32Array(TILE_GRID * TILE_GRID) };
};
const px = (c: number) => c * CELL_PX + CELL_PX / 2;
const unitAt = (
  side: 0 | 1,
  cx: number,
  cy: number,
  extra: Partial<BattleEntity> = {}
): BattleEntity => ({ ...testUnit(side, px(cx), px(cy)), kind: 0, ...extra });

/** A wall from (50, 40) to (50, 60) with a two-cell gate at (50, 50..51). */
const castleMap = () => {
  const walls: [number, number, number][] = [];
  for (let y = 40; y <= 60; y++) walls.push([50, y, CELL_BLOCKED | CELL_WALL]);
  return blankMap(walls);
};
const gate: Gate = {
  building: 0,
  cells: [
    { x: 50, y: 50 },
    { x: 50, y: 51 },
  ],
  tiles: [{ x: 25, y: 25, index: 7 }],
};

describe('towers and walls', () => {
  it('reads elevated, wall and doorway cells from the map flags', () => {
    const map = blankMap([
      [1, 1, CELL_ELEVATED],
      [2, 2, CELL_BLOCKED | CELL_WALL],
      [3, 3, CELL_WALL],
    ]);
    const t = battleTerrain(map);
    expect(t.elevated(1, 1)).toBe(true);
    expect(t.elevated(2, 2)).toBe(false);
    expect(t.wall(2, 2)).toBe(true);
    expect(t.wall(3, 3)).toBe(true);
    const door = doorwayOn(map);
    expect(door(3, 3)).toBe(true);
    expect(door(2, 2)).toBe(false);
    expect(door(-1, 0)).toBe(false);
    expect(passableOn(map)(2, 2)).toBe(false);
    expect(passableOn(map)(3, 3)).toBe(true);
    expect(passableOn(map)(-1, 0)).toBe(false);
  });

  it('lifts the fog by the unit sight, 2 tiles more in a building', () => {
    const map = blankMap([[1, 1, CELL_ELEVATED]]);
    const rules = draculaUnitRules(battleTerrain(map));
    const withSight = (type: number, sight: number, cx = 4) => {
      const e = unitAt(0, cx, cx);
      e.unit!.type = type;
      e.stats = { ...e.stats!, sight };
      return e;
    };
    expect(revealTiles(withSight(0, 2), rules)).toBe(2);
    expect(revealTiles(withSight(1, 5), rules)).toBe(5);
    expect(revealTiles(withSight(0, 2, 1), rules)).toBe(4);
    expect(revealTiles(withSight(0, 7), rules)).toBe(7);
  });

  it('explores a ring of sight + 1, wider for shooters and siege units', () => {
    const ring = (type: number, sight: number) => {
      const e = unitAt(0, 4, 4);
      e.unit!.type = type;
      e.stats = { ...e.stats!, sight };
      return exploreTiles(e);
    };
    expect(ring(0, 2)).toBe(3);
    expect(ring(1, 4)).toBe(7);
    expect(ring(3, 4)).toBe(7);
    expect(ring(6, 4)).toBe(9);
    expect(ring(7, 5)).toBe(10);
    expect(ring(0, 7)).toBe(8);
  });

  it('marks the ring as known land around the sight', () => {
    const rules = draculaUnitRules();
    const w = createWorld<BattleEntity>();
    const us = unitAt(0, 50, 50);
    us.stats = { ...us.stats!, sight: 2 };
    w.add(us);
    const fog = new FogGrid(TILE_GRID, 2);
    revealSystem(w, fog, rules);
    const [cx, cy] = [
      Math.floor(px(50) / TILE_PX),
      Math.floor(px(50) / TILE_PX),
    ];
    expect(fog.at(cx + 2, cy)).toBe(Fog.Seen);
    expect(fog.at(cx + 3, cy)).toBe(Fog.Known);
    expect(fog.at(cx + 4, cy)).toBe(Fog.Unexplored);
  });

  it('lets only our living units lift the shadow of war', () => {
    const rules = draculaUnitRules();
    const w = createWorld<BattleEntity>();
    w.add(unitAt(0, 20, 20));
    w.add(unitAt(1, 200, 200));
    w.add({ ...unitAt(0, 100, 20), dying: 0.1 });
    const fog = new FogGrid(TILE_GRID, 2);
    revealSystem(w, fog, rules);
    expect(fog.at(10, 10)).toBe(0);
    expect(fog.at(100, 100)).toBe(2);
    expect(fog.at(50, 10)).toBe(2);
  });

  it('turns land out of sight back into known land every tick', () => {
    const rules = draculaUnitRules();
    const w = createWorld<BattleEntity>();
    const us = unitAt(0, 20, 20);
    w.add(us);
    const fog = new FogGrid(TILE_GRID, 2);
    revealSystem(w, fog, rules);
    expect(fog.at(10, 10)).toBe(Fog.Seen);
    const v = fog.version;
    revealSystem(w, fog, rules);
    expect(fog.version).toBe(v);
    us.position!.x = px(200);
    revealSystem(w, fog, rules);
    expect(fog.at(10, 10)).toBe(Fog.Known);
    expect(fog.at(100, 10)).toBe(Fog.Seen);
    expect(fog.at(100, 100)).toBe(Fog.Unexplored);
  });
});

describe('gates', () => {
  const make = (resumeOpen?: boolean[]) => {
    const map = castleMap();
    const world = createWorld<BattleEntity>();
    const onChange = vi.fn();
    const gates = createGates({
      map,
      world,
      found: [gate],
      stateOf: () => 0,
      owner: 0,
      resumeOpen,
      onChange,
    });
    return { map, world, gates, onChange };
  };

  it('start shut', () => {
    const { gates, map } = make();
    expect(gates.opened()).toEqual([false]);
    // The gate cells come from BUILDING.MAP as walls; shutting keeps them blocked.
    expect(isBlocked(map, 50, 50)).toBe(true);
  });

  it('reopens the gates a saved battle had open', () => {
    const { gates, map, onChange } = make([true]);
    expect(gates.opened()).toEqual([true]);
    expect(isBlocked(map, 50, 50)).toBe(false);
    expect(onChange).not.toHaveBeenCalled(); // opened while created: not reported
  });

  it('let us open and shut our own gate with nothing selected', () => {
    const { gates, map, onChange, world } = make();
    const walker = world.add({
      ...unitAt(0, 10, 10),
      path: [{ x: 11, y: 10 }],
    });
    const p = { x: px(50), y: px(51) };
    expect(gates.at(p)).toBe(0);
    expect(gates.at({ x: px(60), y: px(51) })).toBe(-1);
    expect(gates.click(p, [walker])).toBe(false);
    expect(gates.click(p, [])).toBe(true);
    expect(isBlocked(map, 50, 51)).toBe(false);
    expect(walker.repathIn).toBe(0); // paths are planned again around the change
    expect(gates.click(p, [])).toBe(true);
    expect(isBlocked(map, 50, 51)).toBe(true);
    expect(onChange.mock.calls).toEqual([[0], [0]]);
    expect(gates.click({ x: 0, y: 0 }, [])).toBe(false);
  });
});

describe('garrisons and camp spots', () => {
  const field = (): Field => {
    const map = blankMap();
    return {
      map,
      ground: openGround((x, y) => !isBlocked(map, x, y)),
      taken: new Set(),
    };
  };

  it('places each unit on its own free cells, 2x2 units included', () => {
    const f = field();
    const out = placeArmy(f, { 0: 3, 3: 2 }, 1, { x: 100, y: 100 });
    expect(out.map((p) => p.kind)).toEqual([0, 0, 0, 3, 3]);
    expect(out.every((p) => p.side === 1 && !p.hold)).toBe(true);
    const cells = out.flatMap((p) =>
      p.kind === 3
        ? [0, 1].flatMap((dx) =>
            [0, 1].map((dy) => `${p.cell.x + dx},${p.cell.y + dy}`)
          )
        : [`${p.cell.x},${p.cell.y}`]
    );
    expect(new Set(cells).size).toBe(cells.length);
    expect(f.taken.size).toBe(cells.length);
  });

  it('packs an army with no gaps between neighbours', () => {
    const f = field();
    const out = placeArmy(f, { 0: 8, 1: 8, 3: 4 }, 0, { x: 100, y: 100 });
    expect(out).toHaveLength(20);
    const rows = new Map<number, typeof out>();
    for (const p of out) rows.set(p.cell.y, [...(rows.get(p.cell.y) ?? []), p]);
    for (const row of rows.values()) {
      row.sort((a, b) => a.cell.x - b.cell.x);
      for (let k = 1; k < row.length; k++) {
        const prev = row[k - 1];
        expect(row[k].cell.x).toBe(prev.cell.x + (prev.kind >= 3 ? 2 : 1));
      }
    }
    const cells = out.flatMap((p) => {
      const size = p.kind >= 3 ? 2 : 1;
      return Array.from(
        { length: size * size },
        (_, j) => `${p.cell.x + (j % size)},${p.cell.y + Math.floor(j / size)}`
      );
    });
    expect(new Set(cells).size).toBe(cells.length);
    expect(f.taken.size).toBe(cells.length);
  });

  it('keeps a held post tight and skips blocked cells', () => {
    const f = field();
    f.taken.add('100,100');
    const out = placeArmy(f, { 1: 5 }, 0, { x: 100, y: 100 }, true);
    expect(out).toHaveLength(5);
    expect(out.some((p) => p.cell.x === 100 && p.cell.y === 100)).toBe(false);
    const xs = out.map((p) => p.cell.x);
    const ys = out.map((p) => p.cell.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThanOrEqual(3);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2);
  });

  const tower = (kind: number, x: number, y: number): Building =>
    ({ kind, x, y, county: 0, src: [0, 0, 2, 2] }) as unknown as Building;

  it('mans Fagaras’s fixed tower with 5 crossbowmen holding their post', () => {
    const buildings = [
      tower(2, 10, 10),
      tower(1, 20, 20),
      tower(1, 30, 30),
      tower(1, 40, 40),
    ];
    const out = garrisonArmy(
      field(),
      {
        county: 3,
        buildings,
        camps: [[200, 200]],
        defendAt: { x: 120, y: 120 },
      },
      { 0: 4, 1: 7 },
      0
    );
    const held = out.filter((p) => p.hold);
    expect(held).toHaveLength(5);
    expect(held.every((p) => p.kind === 1)).toBe(true);
    // Near building 3's post at (x*2+3, y*2+3).
    expect(Math.hypot(held[0].cell.x - 83, held[0].cell.y - 83)).toBeLessThan(
      4
    );
    // Fagaras has no camps: the rest hold the castle.
    expect(out.filter((p) => !p.hold)).toHaveLength(6);
    expect(
      out.every(
        (p) => p.hold || Math.hypot(p.cell.x - 200, p.cell.y - 200) > 20
      )
    ).toBe(true);
  });

  it('sends about 40% of the rest to the camp spots elsewhere', () => {
    const out = garrisonArmy(
      field(),
      {
        county: 0,
        buildings: [tower(0, 20, 20)],
        camps: [
          [200, 200],
          [200, 40],
        ],
        defendAt: { x: 120, y: 120 },
      },
      { 0: 20, 1: 5 },
      1,
      () => 0
    );
    const near = (x: number, y: number) =>
      out.filter((p) => !p.hold && Math.hypot(p.cell.x - x, p.cell.y - y) < 20)
        .length;
    // Tower kind 0 takes 5 crossbowmen; 20 swordsmen remain, 40% split over 2 camps.
    expect(out.filter((p) => p.hold)).toHaveLength(5);
    expect(near(200, 200)).toBe(4);
    expect(near(200, 40)).toBe(4);
    expect(near(120, 120)).toBe(12);
  });
});

describe('our troops where the last battle left them', () => {
  const field = (map = blankMap()): Field => ({
    map,
    ground: openGround((x, y) => !isBlocked(map, x, y)),
    taken: new Set(),
  });
  const keep = {
    county: 0,
    buildings: [] as Building[],
    camps: [] as [number, number][],
    defendAt: { x: 120, y: 120 },
  };
  const at = (p: { cell: { x: number; y: number } }) =>
    `${p.cell.x},${p.cell.y}`;

  it('start each unit on the place its kind kept, holding the posts they held', () => {
    const out = placeDefenders(
      field(),
      keep,
      { 0: 2, 3: 1 },
      [
        { kind: 0, x: 40, y: 50 },
        { kind: 3, x: 80, y: 90 },
        { kind: 0, x: 41, y: 52, hold: true },
      ],
      0
    );
    expect(out).toEqual([
      { kind: 0, side: 0, cell: { x: 40, y: 50 }, hold: false },
      { kind: 3, side: 0, cell: { x: 80, y: 90 }, hold: false },
      { kind: 0, side: 0, cell: { x: 41, y: 52 }, hold: true },
    ]);
  });

  it('start each unit with the stance its place kept', () => {
    const out = placeDefenders(
      field(),
      keep,
      { 0: 2 },
      [
        { kind: 0, x: 40, y: 50, mind: 'berserk' },
        { kind: 0, x: 42, y: 50 },
      ],
      0
    );
    expect(out.map((p) => p.mind)).toEqual(['berserk', undefined]);
  });

  it('leave the places of units that fell or left since empty', () => {
    const out = placeDefenders(
      field(),
      keep,
      { 0: 1 },
      [
        { kind: 0, x: 40, y: 50 },
        { kind: 0, x: 41, y: 50 },
        { kind: 1, x: 60, y: 60 },
      ],
      0
    );
    expect(out.map(at)).toEqual(['40,50']);
  });

  it('bring units trained or arrived since to the castle', () => {
    const out = placeDefenders(
      field(),
      keep,
      { 0: 1, 1: 3 },
      [
        { kind: 0, x: 40, y: 50 },
        { kind: 1, x: 60, y: 60 },
      ],
      0
    );
    expect(out.slice(0, 2).map(at)).toEqual(['40,50', '60,60']);
    const fresh = out.slice(2);
    expect(fresh.map((p) => p.kind)).toEqual([1, 1]);
    for (const p of fresh)
      expect(Math.hypot(p.cell.x - 120, p.cell.y - 120)).toBeLessThan(6);
  });

  it('move a unit whose place is blocked or taken to the nearest free cells', () => {
    const f = field(blankMap([[40, 50, CELL_BLOCKED]]));
    f.taken.add('80,90');
    const out = placeDefenders(
      f,
      keep,
      { 0: 1, 3: 1 },
      [
        { kind: 0, x: 40, y: 50 },
        { kind: 3, x: 80, y: 90 },
      ],
      0
    );
    expect(out[0].cell).toEqual({ x: 39, y: 49 });
    // One cell along, its whole 2x2 footprint clear of the taken cell, and now taken itself.
    expect(out[1].cell).toEqual({ x: 81, y: 89 });
    for (const c of ['81,89', '82,89', '81,90', '82,90'])
      expect(f.taken.has(c)).toBe(true);
  });

  it('place the army as a garrison when nothing of it was kept', () => {
    const army = { 0: 6, 1: 4 };
    const garrison = garrisonArmy(field(), keep, army, 0, () => 0);
    expect(placeDefenders(field(), keep, army, undefined, 0, () => 0)).toEqual(
      garrison
    );
    // Places only of kinds the county no longer has count as nothing kept.
    expect(
      placeDefenders(field(), keep, army, [{ kind: 3, x: 9, y: 9 }], 0, () => 0)
    ).toEqual(garrison);
  });
});

describe('veterans', () => {
  it('is a veteran above 15 blows (cmp [unit+8], 0xf)', () => {
    expect(isVeteran(unitAt(0, 1, 1, { blows: 16 }))).toBe(true);
    expect(isVeteran(unitAt(0, 1, 1, { blows: 15 }))).toBe(false);
    expect(isVeteran(unitAt(0, 1, 1))).toBe(false);
  });
});

describe('wounds', () => {
  it('deploys a unit with its kept share of its hit points, at least 1', () => {
    expect(startingHp(20)).toBe(20);
    expect(startingHp(20, 0.5)).toBe(10);
    expect(startingHp(20, 0.01)).toBe(1);
    expect(startingHp(20, 0)).toBe(1);
  });
});

describe('Flee', () => {
  const u = (cx = 100, cy = 100) =>
    unitAt(0, cx, cy, { stats: { sight: 2 } as never });

  it('runs away from the enemies in sight, further from more of them', () => {
    const foes = (n: number) =>
      Array.from({ length: n }, () => unitAt(1, 104, 100));
    const near = () => 0;
    expect(fleeGoal(u(), foes(1), near)).toEqual({ x: 98, y: 100 });
    expect(fleeGoal(u(), foes(5), near)).toEqual({ x: 95, y: 100 });
    expect(fleeGoal(u(), foes(10), near)).toEqual({ x: 90, y: 100 });
    expect(fleeGoal(u(), foes(1), () => 0.99)).toEqual({ x: 89, y: 100 });
    expect(fleeGoal(u(1, 100), [unitAt(1, 3, 100)], () => 0.99)).toEqual({
      x: 0,
      y: 100,
    });
  });

  it('stays put with no enemy within 2 * sight + 2 cells', () => {
    expect(fleeGoal(u(), [])).toBeUndefined();
    expect(fleeGoal(u(), [unitAt(1, 106, 100)])).toBeUndefined();
    expect(fleeGoal(u(), [unitAt(1, 105, 100)])).toBeDefined();
  });
});

describe('leaving a battle', () => {
  const entry = { x: 0, y: 0 };

  it('costs units by distance, fighting and the enemy’s share of the field', () => {
    const far = unitAt(0, 200, 10);
    const engaged = unitAt(0, 200, 10, { target: {} });
    const foes = [unitAt(1, 5, 5), unitAt(1, 6, 5)];
    // Half of the living are enemies: 200/512 * 1/2 = 19.5%, and 44.5% while fighting.
    const all = [far, engaged, ...foes];
    expect(leaveLosses(all, entry, () => 0.19)).toEqual([far, engaged]);
    expect(leaveLosses(all, entry, () => 0.2)).toEqual([engaged]);
    expect(leaveLosses(all, entry, () => 0.45)).toEqual([]);
  });

  it('costs nothing once no enemy is left', () => {
    const dead = unitAt(1, 5, 5, { dying: 0 });
    expect(leaveLosses([unitAt(0, 200, 10), dead], entry, () => 0)).toEqual([]);
  });
});

describe('snapshot', () => {
  it('keeps the living units, the fog, the camera, the gates and the structures', () => {
    const w = createWorld<BattleEntity>();
    w.add(
      unitAt(0, 5, 6, {
        kind: 3,
        mind: 'berserk',
        hold: true,
        blows: 17,
      })
    );
    w.add({ ...unitAt(1, 7, 7), dying: 0.2 });
    const fog = new FogGrid(TILE_GRID, 1);
    const s = takeSnapshot({
      county: 4,
      elapsed: 12,
      world: w,
      fog,
      camera: { x: -10, y: -20, scale: 2 },
      gates: [true, false],
      structures: [[25, 30, 164]],
      damage: { 0: 91 },
    });
    expect(s).toMatchObject({
      county: 4,
      elapsed: 12,
      gates: [true, false],
      structures: [[25, 30, 164]],
      damage: { 0: 91 },
      camera: { x: -10, y: -20, scale: 2 },
    });
    expect(s.units).toEqual([
      {
        kind: 3,
        side: 0,
        x: px(5),
        y: px(6),
        hp: 20,
        dir: 0,
        mind: 'berserk',
        hold: true,
        blows: 17,
      },
    ]);
    const back = new FogGrid(TILE_GRID, 2);
    back.load(s.fog);
    expect(back.cells).toEqual(fog.cells);
  });

  it('keeps the bodies on the field, apart from the living, through a save', () => {
    const w = createWorld<BattleEntity>();
    w.add(unitAt(0, 5, 6, { kind: 3 }));
    const body = w.add({
      ...unitAt(1, 7, 8, { kind: 1 }),
      dying: -4,
    });
    body.health!.hp = 0;
    body.unit!.dir = 5;
    const s = takeSnapshot({
      county: 1,
      elapsed: 3,
      world: w,
      fog: new FogGrid(TILE_GRID, 1),
      camera: { x: 0, y: 0, scale: 1 },
      gates: [],
      structures: [],
      damage: {},
    });
    expect(s.units).toHaveLength(1);
    expect(s.corpses).toEqual([
      { kind: 1, side: 1, x: px(7), y: px(8), dir: 5 },
    ]);
    // A save is JSON: the bodies survive that, and an older save has none.
    expect(JSON.parse(JSON.stringify(s)).corpses).toEqual(s.corpses);
  });

  it('restores the blow counter, and reads the veteran flag of an older save', () => {
    expect(savedBlows({ blows: 9 })).toBe(9);
    expect(savedBlows({ blows: 0, veteran: true })).toBe(0);
    expect(savedBlows({ veteran: true })).toBe(16);
    expect(savedBlows({ veteran: false })).toBe(0);
    expect(savedBlows({})).toBe(0);
  });

  it('puts a resumed unit back on the centre of its cell', () => {
    expect(resumedPosition({ x: 47, y: 3 })).toEqual({ x: 50, y: 10 });
  });
});

describe('battle result', () => {
  it('counts survivors and keeps each one’s wounds and blows per side, and hands on the fog', () => {
    const w = createWorld<BattleEntity>();
    const hurt = w.add(unitAt(0, 1, 1, { kind: 1, blows: 16 }));
    hurt.health!.hp = 10;
    w.add(unitAt(0, 2, 2, { kind: 1 }));
    w.add(unitAt(0, 2, 3, { kind: 1, blows: 4 }));
    w.add(unitAt(1, 3, 3, { kind: 3 }));
    w.add({ ...unitAt(1, 4, 4, { kind: 3 }), dying: 0.1 });
    const r = battleResult(
      w,
      0,
      { 1: { total: 91, tiles: [[25, 30, 164]] } },
      '1cn4'
    );
    expect(r).toEqual({
      winner: 0,
      survivors: [{ 1: 3 }, { 3: 1 }],
      // in the order they were deployed; a fresh unit between keeps its place in the list
      conditions: [
        { 1: [{ hp: 0.5, blows: 16 }, {}, { blows: 4 }] },
        undefined,
      ],
      damage: { 1: { total: 91, tiles: [[25, 30, 164]] } },
      fog: '1cn4',
      positions: [
        { kind: 1, x: 1, y: 1 },
        { kind: 1, x: 2, y: 2 },
        { kind: 1, x: 2, y: 3 },
      ],
    });
  });

  it('keeps where our living units stand: the cell they pass through, and whether they hold their post', () => {
    const w = createWorld<BattleEntity>();
    // Walking from cell (5, 6) towards (6, 6), and a knight holding a tower post.
    w.add({
      ...unitAt(0, 5, 6),
      position: { x: px(5) + CELL_PX * 0.7, y: px(6) },
    });
    w.add(unitAt(0, 30, 31, { kind: 3, hold: true }));
    w.add({ ...unitAt(0, 9, 9), dying: 0.2 });
    w.add(unitAt(1, 12, 12));
    expect(battleResult(w, 0, {}).positions).toEqual([
      { kind: 0, x: 6, y: 6 },
      { kind: 3, x: 30, y: 31, hold: true },
    ]);
  });

  it('keeps each living unit’s stance with its place', () => {
    const w = createWorld<BattleEntity>();
    w.add(unitAt(0, 5, 6, { mind: 'berserk' }));
    w.add(unitAt(0, 7, 6, { mind: 'coward' }));
    w.add(unitAt(0, 9, 6));
    expect(battleResult(w, 0, {}).positions).toEqual([
      { kind: 0, x: 5, y: 6, mind: 'berserk' },
      { kind: 0, x: 7, y: 6, mind: 'coward' },
      { kind: 0, x: 9, y: 6 },
    ]);
  });
});

describe('orders', () => {
  const noFlee = () => undefined;
  const open = () => true;
  const ground = () => ({ map: blankMap(), passable: open });

  it('picks the mode for the next order with Walk, Attack and Patrol', () => {
    expect(applyCommand('attack', [], noFlee)).toBe('attack');
    expect(applyCommand('patrol', [], noFlee)).toBe('patrol');
    expect(applyCommand('stop', [], noFlee)).toBeUndefined();
  });

  it('stops, guards and sets stances for the selected units', () => {
    const u = unitAt(0, 1, 1, {
      path: [{ x: 2, y: 1 }],
      forcedMove: true,
      hold: true,
    });
    applyCommand('stop', [u], noFlee);
    expect(u).toMatchObject({
      path: undefined,
      forcedMove: false,
      hold: false,
    });
    applyCommand('guard', [u], noFlee);
    expect(u.hold).toBe(true);
    applyCommand('coward', [u], noFlee);
    expect(u.mind).toBe('coward');
  });

  it('makes the selected units flee, except guards', () => {
    const u = unitAt(0, 1, 1);
    const guard = unitAt(0, 2, 1, { hold: true });
    const ran: BattleEntity[] = [];
    applyCommand('flee', [u, guard], (e) => ran.push(e));
    expect(ran).toEqual([u]);
  });

  it('runs whatever the unit was doing', () => {
    const u = unitAt(0, 1, 1, { target: {}, attackMove: true });
    runTo(u, { x: 6, y: 1 }, ground());
    expect(u.path?.at(-1)).toEqual({ x: 6, y: 1 });
    expect(u).toMatchObject({
      target: undefined,
      attackMove: false,
      forcedMove: true,
    });
  });

  it('attacks the enemy clicked on, a target kept however far it runs', () => {
    const a = unitAt(0, 1, 1, { hold: true, path: [{ x: 2, y: 2 }] });
    const foe = unitAt(1, 9, 9);
    orderUnits([a], foe.position!, foe, null, ground());
    expect(a.target).toBe(foe);
    expect(a.ordered).toBe(true);
    expect(a.hold).toBe(false);
    expect(a.path).toBeUndefined();
  });

  it('sends juggernauts only at siege equipment, leaving them be otherwise', () => {
    const ram = unitAt(0, 1, 1, { hold: true });
    ram.unit!.type = 5;
    const sword = unitAt(0, 3, 3);
    const foe = unitAt(1, 9, 9);
    orderUnits([ram, sword], foe.position!, foe, null, ground());
    expect(ram.target).toBeUndefined();
    expect(ram.hold).toBe(true);
    expect(sword.target).toBe(foe);
    foe.unit!.type = 6;
    orderUnits([ram], foe.position!, foe, null, ground());
    expect(ram.target).toBe(foe);
  });

  it('sets units off on a manoeuvre route, and Stop ends it', () => {
    const a = unitAt(0, 1, 1);
    const b = unitAt(0, 2, 1);
    startRoute(
      [a, b],
      [
        { x: 10, y: 1 },
        { x: 10, y: 8 },
        { x: 3, y: 8 },
      ],
      ground()
    );
    for (const u of [a, b]) {
      expect(u.path!.at(-1)).toEqual({ x: 10, y: 1 });
      expect(u.route).toEqual([
        { x: 10, y: 8 },
        { x: 3, y: 8 },
      ]);
      expect(u.forcedMove).toBe(true);
    }
    expect(applyCommand('manoeuvre', [a], () => {})).toBe('manoeuvre');
    applyCommand('stop', [a], () => {});
    expect(a.route).toBeUndefined();
    orderUnits([b], { x: px(5), y: px(5) }, undefined, null, ground());
    expect(b.route).toBeUndefined();
  });

  it('queues Shift + right-click orders after what a unit is doing', () => {
    const idle = unitAt(0, 1, 1);
    const busy = unitAt(0, 2, 1);
    const foe = unitAt(1, 9, 9);
    orderUnits([busy], { x: px(10), y: px(1) }, undefined, null, ground());
    queueOrder([idle, busy], { x: px(10), y: px(8) }, undefined, ground());
    expect(idle.path!.at(-1)).toEqual({ x: 10, y: 8 });
    expect(idle.route).toBeUndefined();
    expect(busy.path!.at(-1)).toEqual({ x: 10, y: 1 });
    expect(busy.route).toEqual([{ x: 10, y: 8 }]);
    queueOrder([busy], foe.position!, foe, ground());
    expect(busy.route).toEqual([
      { x: 10, y: 8 },
      { x: 9, y: 9, target: foe },
    ]);
    orderUnits([busy], { x: px(5), y: px(5) }, undefined, null, ground());
    expect(busy.route).toBeUndefined();
  });

  it('sends every unit of a group to a cell of its own by the click when formation walking is off', () => {
    const units = [0, 1, 2, 3].map((i) => unitAt(0, 10 + i, 10));
    orderUnits(units, { x: px(40), y: px(40) }, undefined, 'attack', ground());
    const ends = units.map((u) => u.path!.at(-1)!);
    expect(ends).toContainEqual({ x: 40, y: 40 });
    expect(new Set(ends.map((c) => `${c.x},${c.y}`)).size).toBe(4);
    for (const c of ends) {
      expect(Math.max(Math.abs(c.x - 40), Math.abs(c.y - 40))).toBe(
        c.x === 40 && c.y === 40 ? 0 : 1
      );
    }
    expect(units.every((u) => u.forcedMove && u.attackMove)).toBe(true);
  });

  it('spreads such a group over the cells around the click', () => {
    const w = createWorld<BattleEntity>();
    const units = [0, 1, 2, 3, 4, 5].map((i) => w.add(unitAt(0, 10 + i, 10)));
    orderUnits(units, { x: px(20), y: px(16) }, undefined, null, ground());
    const rules = draculaUnitRules();
    for (let i = 0; i < 600; i++) {
      movementSystem(w, FRAME_SECONDS, rules, open);
    }
    const ends = units.map((u) => ({
      x: Math.floor(u.position!.x / CELL_PX),
      y: Math.floor(u.position!.y / CELL_PX),
    }));
    expect(units.every((u) => !u.path?.length && !u.forcedMove)).toBe(true);
    expect(new Set(ends.map((c) => `${c.x},${c.y}`)).size).toBe(6);
    expect(ends).toContainEqual({ x: 20, y: 16 });
    for (const c of ends) {
      expect(Math.hypot(c.x - 20, c.y - 16)).toBeLessThan(6);
    }
  });

  describe('a click on ground a unit cannot stand on (FUN_004593f0)', () => {
    const order = (u: BattleEntity, x: number, passable: Passable) =>
      orderUnits([u], { x: px(x), y: px(10) }, undefined, null, {
        map: blankMap(),
        passable,
      });
    const wall = (x: number) => x < 20 || x > 24;

    it('comes back towards the unit to the first open cell', () => {
      const u = unitAt(0, 10, 10);
      order(u, 22, wall);
      expect(u.path!.at(-1)).toEqual({ x: 19, y: 10 });
      const beyond = unitAt(0, 30, 10);
      order(beyond, 22, wall);
      expect(beyond.path!.at(-1)).toEqual({ x: 25, y: 10 });
    });

    it('comes back until all four cells of a 2x2 unit are clear', () => {
      const knight = unitAt(0, 10, 10);
      knight.unit!.type = 3;
      order(knight, 22, wall);
      expect(knight.path!.at(-1)).toEqual({ x: 18, y: 10 });
    });

    it('stops a unit when that leads back to its own cell', () => {
      const u = unitAt(0, 19, 10, { path: [{ x: 18, y: 10 }] });
      order(u, 22, wall);
      expect(u.path).toBeUndefined();
      expect(u.forcedMove).toBe(false);
    });
  });

  describe('formation walking (FUN_0044b430)', () => {
    const cellUnder = (u: BattleEntity) => ({
      x: Math.floor(u.position!.x / CELL_PX),
      y: Math.floor(u.position!.y / CELL_PX),
    });

    it('lets the unit nearest to the click lead, the others walking its path beside it', () => {
      // Manhattan distances to (40, 12): 31, 28 and 30, so the middle one leads.
      const units = [unitAt(0, 10, 11), unitAt(0, 12, 12), unitAt(0, 10, 12)];
      orderUnits(
        units,
        { x: px(40), y: px(12) },
        undefined,
        null,
        ground(),
        true
      );
      const [a, leader, c] = units.map((u) => u.path!);
      expect(leader.at(-1)).toEqual({ x: 40, y: 12 });
      // Each keeps its distance to the leader at every step...
      expect(a).toEqual(leader.map((p) => ({ x: p.x - 2, y: p.y - 1 })));
      expect(c).toEqual(leader.map((p) => ({ x: p.x - 2, y: p.y })));
      // ...and arrives in the shape the group set out in.
      expect(a.at(-1)).toEqual({ x: 38, y: 11 });
      expect(c.at(-1)).toEqual({ x: 38, y: 12 });
      expect(units.every((u) => u.forcedMove)).toBe(true);
    });

    it('takes the first of the nearest units as the leader on a tie', () => {
      const units = [unitAt(0, 10, 9), unitAt(0, 10, 11)];
      orderUnits(
        units,
        { x: px(20), y: px(10) },
        undefined,
        null,
        ground(),
        true
      );
      expect(units[0].path!.at(-1)).toEqual({ x: 20, y: 10 });
      expect(units[1].path!.at(-1)).toEqual({ x: 20, y: 12 });
    });

    it('has a follower find its own way to its place once it reaches a blocked cell (FUN_004580e0)', () => {
      // A wall across row 5 from x 20 to 24 stands in the follower's way.
      const passable = (x: number, y: number) =>
        !(y === 5 && x >= 20 && x <= 24);
      const w = createWorld<BattleEntity>();
      const leader = w.add(unitAt(0, 10, 10));
      const follower = w.add(unitAt(0, 9, 5));
      orderUnits(
        [leader, follower],
        { x: px(30), y: px(10) },
        undefined,
        null,
        { map: blankMap(), passable },
        true
      );
      // It is sent straight through...
      expect(follower.path).toEqual(
        leader.path!.map((c) => ({ x: c.x - 1, y: c.y - 5 }))
      );
      // ...keeps to that up to the wall, and goes round from there.
      const rules = draculaUnitRules();
      let turned = -1;
      for (let i = 0; i < 1500; i++) {
        movementSystem(w, FRAME_SECONDS, rules, passable);
        const c = cellUnder(follower);
        expect(passable(c.x, c.y)).toBe(true);
        if (turned < 0 && c.y !== 5) turned = c.x;
      }
      expect(turned).toBeGreaterThanOrEqual(19);
      expect(cellUnder(leader)).toEqual({ x: 30, y: 10 });
      expect(cellUnder(follower)).toEqual({ x: 29, y: 5 });
    });

    it('keeps a follower on the map whose place would be off it', () => {
      const w = createWorld<BattleEntity>();
      const leader = w.add(unitAt(0, 12, 2));
      const follower = w.add(unitAt(0, 9, 1));
      orderUnits(
        [leader, follower],
        { x: px(20), y: px(0) },
        undefined,
        null,
        ground(),
        true
      );
      // It takes the free cell nearest its place, on the map, at once.
      expect(follower.path!.at(-1)).toEqual({ x: 17, y: 0 });
      const rules = draculaUnitRules();
      for (let i = 0; i < 1000; i++) {
        movementSystem(w, FRAME_SECONDS, rules, open);
        expect(cellUnder(follower).y).toBeGreaterThanOrEqual(0);
      }
      expect(cellUnder(leader)).toEqual({ x: 20, y: 0 });
      expect(follower.path?.length).toBeFalsy();
      expect(cellUnder(follower)).toEqual({ x: 17, y: 0 });
    });

    it('stops a leader that is there already and leaves the others be', () => {
      const units = [unitAt(0, 10, 10), unitAt(0, 11, 10)];
      for (const u of units) {
        u.path = [{ x: 12, y: 12 }];
        u.forcedMove = true;
      }
      orderUnits(
        units,
        { x: px(10), y: px(10) },
        undefined,
        null,
        ground(),
        true
      );
      expect(units[0].path).toBeUndefined();
      expect(units[1].path).toEqual([{ x: 12, y: 12 }]);
    });

    it('gives nobody the order when the leader finds no path', () => {
      const island = (x: number, y: number) =>
        (Math.abs(x - 10) <= 2 && Math.abs(y - 10) <= 2) || x > 90;
      const units = [unitAt(0, 10, 10), unitAt(0, 11, 10)];
      units[1].path = [{ x: 12, y: 10 }];
      units[1].forcedMove = true;
      orderUnits(
        units,
        { x: px(100), y: px(10) },
        undefined,
        null,
        { map: blankMap(), passable: island },
        true
      );
      expect(units[0].path).toBeUndefined();
      expect(units[1].path).toEqual([{ x: 12, y: 10 }]);
      expect(units[1].forcedMove).toBe(true);
    });

    it.each([true, false])(
      'patrols in formation with the switch at %s (FUN_0044b180)',
      (formation) => {
        const units = [unitAt(0, 10, 10), unitAt(0, 10, 12)];
        orderUnits(
          units,
          { x: px(20), y: px(10) },
          undefined,
          'patrol',
          ground(),
          formation
        );
        expect(units[1].patrol).toEqual([
          { x: 10, y: 12 },
          { x: 20, y: 12 },
        ]);
      }
    );
  });

  it('patrols between where it stood and the goal; stays put without a path', () => {
    const u = unitAt(0, 10, 10);
    orderUnits([u], { x: px(20), y: px(10) }, undefined, 'patrol', ground());
    expect(u.patrol).toEqual([
      { x: 10, y: 10 },
      { x: 20, y: 10 },
    ]);
    const stuck = unitAt(0, 10, 10);
    // Shut in on a small island far from the goal.
    orderUnits([stuck], { x: px(100), y: px(10) }, undefined, 'walk', {
      map: blankMap(),
      passable: (x, y) =>
        (Math.abs(x - 10) <= 1 && Math.abs(y - 10) <= 1) || x > 90,
    });
    expect(stuck.forcedMove).toBe(false);
  });
});

describe('combat sounds', () => {
  const ev = (kind: UnitEvent['kind'], type: number): UnitEvent => ({
    kind,
    type,
    x: 0,
    y: 0,
  });

  it('plays the weapon of the unit that struck', () => {
    expect(SFX.melee).toContain(combatSound(ev('melee', 0), () => 0.5));
    expect(combatSound(ev('fire', 6))).toBe(SFX.catapultFire);
    expect(combatSound(ev('fire', 7))).toBe(SFX.cannonFire);
    expect(combatSound(ev('misfire', 7))).toBe(SFX.cannonExplode);
    expect(combatSound(ev('fire', 5))).toBe(SFX.juggernaut);
    expect(SFX.bowFire).toContain(combatSound(ev('fire', 1), () => 0.9));
    expect(combatSound(ev('death', 0))).toBeUndefined();
  });
});

describe('alive', () => {
  it('is false for the dying', () => {
    expect(alive({ ...unitAt(0, 0, 0), dying: 0 })).toBe(false);
  });
});
