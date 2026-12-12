import { describe, expect, it } from 'vitest';

import { createCellGrid } from '~/engine/grid/cell-grid';
import { createWorld } from '~/engine/ecs/world';
import { FogGrid } from '~/engine/grid/fog';
import { openGround } from '~/engine/grid/open-ground';
import { alive, type UnitStats } from '~/engine/units/entity';
import type { UnitEvent } from '~/engine/units/systems';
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
  type CountyMap,
  type Gate,
} from '../formats/map';
import { combatSound } from './battle-sounds';
import type { BattleEntity } from './entity';
import { garrisonArmy, placeArmy, type Field } from './garrison';
import {
  BATTER_SECONDS,
  brokenBuildings,
  createGates,
  createSiegeSystem,
  gateCentre,
  gateSystem,
} from './gates';
import { applyCommand, orderUnits, runTo } from './orders';
import { battleResult } from './outcome';
import { fleeGoal, leaveLosses } from './retreat';
import { resumedPosition, takeSnapshot } from './snapshot';
import {
  battleTerrain,
  doorwayOn,
  passableOn,
  revealSystem,
  revealTiles,
  sightTiles,
} from './terrain';
import { draculaUnitRules } from './unit-rules';
import { promote, veteranPool, veteranSystem, VETERAN_KILLS } from './veterans';
import { startingHp, troopHealth } from './wounds';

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

  it('gives each unit type its sight, and 2 tiles more in a building', () => {
    expect([0, 1, 3, 5, 6, 7].map(sightTiles)).toEqual([5, 6, 6, 5, 8, 8]);
    const map = blankMap([[1, 1, CELL_ELEVATED]]);
    const rules = draculaUnitRules(battleTerrain(map));
    expect(revealTiles(unitAt(0, 1, 1), rules)).toBe(7);
    expect(revealTiles(unitAt(0, 4, 4), rules)).toBe(5);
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
});

describe('gates', () => {
  const make = (owner: 0 | 1, damage: Record<number, 1 | 2> = {}) => {
    const map = castleMap();
    const world = createWorld<BattleEntity>();
    const changes: string[] = [];
    const gates = createGates({
      map,
      world,
      found: [gate],
      damage,
      owner,
      onChange: (i, cause) => changes.push(`${i}:${cause}`),
    });
    return { map, world, gates, changes };
  };

  it('start shut, unless the castle is damaged or ruined', () => {
    const shut = make(0);
    expect(shut.gates.opened()).toEqual([false]);
    // The gate cells come from BUILDING.MAP as walls; shutting keeps them blocked.
    expect(isBlocked(shut.map, 50, 50)).toBe(true);
    const damaged = make(0, { 0: 1 });
    expect(damaged.gates.opened()).toEqual([true]);
    expect(damaged.gates.list[0].broken).toBe(true);
    expect(isBlocked(damaged.map, 50, 50)).toBe(false);
    expect(damaged.changes).toEqual([]); // opened while created: not reported
    expect(make(0, { 0: 2 }).gates.list).toHaveLength(0);
  });

  it('reopens the gates a saved battle had open', () => {
    const map = castleMap();
    const gates = createGates({
      map,
      world: createWorld(),
      found: [gate],
      damage: {},
      owner: 0,
      resumeOpen: [true],
    });
    expect(gates.opened()).toEqual([true]);
    expect(gates.list[0].broken).toBe(false);
  });

  it('let us open and shut our own gate with nothing selected', () => {
    const { gates, map, changes, world } = make(0);
    const walker = world.add({
      ...unitAt(0, 10, 10),
      path: [{ x: 11, y: 10 }],
    });
    const p = { x: px(50), y: px(51) };
    expect(gates.at(p)).toBe(0);
    expect(gates.at({ x: px(60), y: px(51) })).toBe(-1);
    expect(gates.click(p, [walker])).toBeNull();
    expect(gates.click(p, [])).toBe('toggled');
    expect(isBlocked(map, 50, 51)).toBe(false);
    expect(walker.repathIn).toBe(0); // paths are planned again around the change
    expect(gates.click(p, [])).toBe('toggled');
    expect(isBlocked(map, 50, 51)).toBe(true);
    expect(changes).toEqual(['0:click', '0:click']);
    expect(gates.click({ x: 0, y: 0 }, [])).toBeNull();
  });

  it('send selected juggernauts at an enemy gate, which breaks when they arrive', () => {
    const { gates, world, map, changes } = make(1);
    const ram = world.add(unitAt(0, 40, 50, { kind: 5, hold: true }));
    const sword = world.add(unitAt(0, 40, 52));
    const p = { x: px(50), y: px(50) };
    expect(gates.click(p, [sword])).toBeNull();
    expect(gates.click(p, [ram, sword])).toBe('rammed');
    expect(ram.ram).toBe(0);
    expect(ram.hold).toBe(false);
    expect(ram.forcedMove).toBe(true);
    expect(ram.path?.length).toBeGreaterThan(0);
    expect(sword.ram).toBeUndefined();
    // Not there yet: nothing happens.
    gateSystem(world, 0.1, gates);
    expect(gates.opened()).toEqual([false]);
    const end = ram.path![ram.path!.length - 1];
    ram.position = { x: px(end.x), y: px(end.y) };
    gateSystem(world, 0.1, gates);
    expect(gates.opened()).toEqual([true]);
    expect(gates.list[0].broken).toBe(true);
    expect(isBlocked(map, 50, 50)).toBe(false);
    expect(changes).toEqual(['0:ram']);
    expect(ram.ram).toBeUndefined();
    expect(ram.forcedMove).toBe(false);
    expect(brokenBuildings(gates, {})).toEqual({ 0: 1 });
    expect(brokenBuildings(gates, { 0: 2 })).toEqual({ 0: 2 });
  });

  it('are battered down by enemies standing at our gate long enough', () => {
    const { gates, world, changes } = make(0);
    world.add(unitAt(1, 49, 50));
    world.add(unitAt(0, 49, 51)); // ours do not batter our own gate
    for (let t = 0; t < BATTER_SECONDS - 1; t++) gateSystem(world, 1, gates);
    expect(gates.opened()).toEqual([false]);
    gateSystem(world, 2, gates);
    expect(gates.opened()).toEqual([true]);
    expect(changes).toEqual(['0:batter']);
  });

  it('are not battered when the castle is the enemy’s', () => {
    const { gates, world } = make(1);
    world.add(unitAt(0, 49, 50));
    for (let t = 0; t < 100; t++) gateSystem(world, 1, gates);
    expect(gates.opened()).toEqual([false]);
  });

  it('draw idle attackers to our nearest shut gate every two seconds', () => {
    const { gates, world } = make(0);
    const idle = world.add(unitAt(1, 20, 50));
    const busy = world.add(unitAt(1, 20, 60, { flee: { x: 0, y: 0 } }));
    const near = world.add(unitAt(1, 48, 50));
    const ours = world.add(unitAt(0, 20, 40));
    const siege = createSiegeSystem(gates);
    siege(world, 1);
    expect(idle.path).toBeUndefined();
    siege(world, 1);
    expect(idle.path?.length).toBeGreaterThan(0);
    const end = idle.path![idle.path!.length - 1];
    const c = gateCentre(gates.list[0]);
    expect(Math.hypot(end.x - c.x, end.y - c.y)).toBeLessThan(4);
    expect(busy.path).toBeUndefined();
    expect(near.path).toBeUndefined();
    expect(ours.path).toBeUndefined();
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

describe('veterans', () => {
  it('hands out each side’s veterans to the first units of their kind', () => {
    const pool = veteranPool([{ 0: 1 }, { 1: 2 }]);
    expect(pool.take(0, 0)).toBe(true);
    expect(pool.take(0, 0)).toBe(false);
    expect(pool.take(0, 1)).toBe(false);
    expect(pool.take(1, 1)).toBe(true);
    expect(pool.take(1, 1)).toBe(true);
    expect(pool.take(1, 1)).toBe(false);
    expect(veteranPool().take(0, 0)).toBe(false);
  });

  it('promotes a killer with enough kills to the upgraded stats, keeping its wounds', () => {
    const up: UnitStats = { ...testUnit(0, 0, 0).stats!, hp: 30, attack: 9 };
    const killer: BattleEntity = unitAt(0, 1, 1, { kills: VETERAN_KILLS });
    killer.health!.hp = 15;
    const rookie: BattleEntity = unitAt(0, 2, 2, { kills: 1 });
    const events: UnitEvent[] = [
      { kind: 'melee', type: 0, x: 0, y: 0, killer },
      { kind: 'death', type: 0, x: 0, y: 0, killer },
      { kind: 'death', type: 0, x: 0, y: 0, killer: rookie },
      { kind: 'death', type: 0, x: 0, y: 0 },
    ];
    veteranSystem(events, () => up);
    expect(killer.veteran).toBe(true);
    expect(killer.health).toEqual({ hp: 25, max: 30 });
    expect(killer.stats!.attack).toBe(9);
    expect(rookie.veteran).toBeUndefined();
    // Promoted once only.
    veteranSystem(events, () => ({ ...up, hp: 99 }));
    expect(killer.health!.max).toBe(30);
    const e = unitAt(0, 0, 0);
    promote(e, up);
    expect(e.health).toEqual({ hp: 30, max: 30 });
  });
});

describe('wounds', () => {
  it('deploys units with their troop’s health share, at least 1 hit point', () => {
    expect(startingHp(20)).toBe(20);
    expect(startingHp(20, 0.5)).toBe(10);
    expect(startingHp(20, 0.01)).toBe(1);
    expect(startingHp(20, 0)).toBe(1);
  });

  it('takes the mean health share of the survivors, healthy with none', () => {
    expect(troopHealth([1, 0.5])).toBe(0.75);
    expect(troopHealth([])).toBe(1);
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
  it('keeps the living units, the fog, the camera and the gates', () => {
    const w = createWorld<BattleEntity>();
    w.add(
      unitAt(0, 5, 6, {
        kind: 3,
        mind: 'berserk',
        hold: true,
        veteran: true,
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
    });
    expect(s).toMatchObject({
      county: 4,
      elapsed: 12,
      gates: [true, false],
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
        veteran: true,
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
    });
    expect(s.units).toHaveLength(1);
    expect(s.corpses).toEqual([
      { kind: 1, side: 1, x: px(7), y: px(8), dir: 5 },
    ]);
    // A save is JSON: the bodies survive that, and an older save has none.
    expect(JSON.parse(JSON.stringify(s)).corpses).toEqual(s.corpses);
  });

  it('puts a resumed unit back on the centre of its cell', () => {
    expect(resumedPosition({ x: 47, y: 3 })).toEqual({ x: 50, y: 10 });
  });
});

describe('battle result', () => {
  it('counts survivors, veterans and health per side, plus our units that left', () => {
    const w = createWorld<BattleEntity>();
    const hurt = w.add(unitAt(0, 1, 1, { kind: 1, veteran: true }));
    hurt.health!.hp = 10;
    w.add(unitAt(0, 2, 2, { kind: 1 }));
    w.add(unitAt(1, 3, 3, { kind: 3 }));
    w.add({ ...unitAt(1, 4, 4, { kind: 3 }), dying: 0.1 });
    const r = battleResult(w, 0, { 1: 1 });
    expect(r).toEqual({
      winner: 0,
      survivors: [{ 1: 2 }, { 3: 1 }],
      veterans: [{ 1: 1 }, {}],
      health: [0.75, 1],
      damage: { 1: 1 },
    });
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

  it('walks a group to distinct cells around the click, fighting on the way in attack mode', () => {
    const units = [0, 1, 2, 3].map((i) => unitAt(0, 10 + i, 10));
    orderUnits(units, { x: px(40), y: px(40) }, undefined, 'attack', ground());
    const ends = units.map((u) => u.path!.at(-1)!);
    expect(new Set(ends.map((c) => `${c.x},${c.y}`)).size).toBe(4);
    for (const c of ends) {
      expect(Math.hypot(c.x - 40, c.y - 40)).toBeLessThan(4);
    }
    expect(units.every((u) => u.forcedMove && u.attackMove)).toBe(true);
  });

  it('packs the group around the click when formation walking is off', () => {
    const units = [0, 1, 2, 3].map((i) => unitAt(0, 10 + i, 10));
    orderUnits(
      units,
      { x: px(40), y: px(40) },
      undefined,
      null,
      ground(),
      false
    );
    const ends = units.map((u) => u.path!.at(-1)!);
    expect(new Set(ends.map((c) => `${c.x},${c.y}`)).size).toBe(4);
    for (const c of ends) {
      expect(Math.hypot(c.x - 40, c.y - 40)).toBeLessThan(2);
    }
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
      passable: (x, y) => Math.abs(x - 10) <= 1 && Math.abs(y - 10) <= 1,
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
    expect(combatSound(ev('fire', 7), () => 0.5)).toBe(SFX.cannonFire);
    expect(combatSound(ev('fire', 7), () => 0)).toBe(SFX.cannonExplode);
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
