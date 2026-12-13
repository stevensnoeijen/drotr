import { describe, expect, it, vi } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import type { Point } from '~/engine/grid/pathfinding';
import { Anim } from '~/engine/units/entity';
import { footprintCentre } from '~/engine/units/rules';
import { strikeSystem } from '~/engine/units/strike';
import {
  animationSystem,
  combatSystem,
  movementSystem,
  type UnitEvent,
} from '~/engine/units/systems';
import { buildingOf, countyWith } from '~/test/building-map';
import { testUnit } from '~/test/unit-fixtures';

import { SFX } from '../audio/sounds';
import type { Building, Kind } from '../data/gamedata';
import { CELL_ELEVATED, CELL_PX, isBlocked, TILE_PX } from '../formats/map';
import { combatSound } from './battle-sounds';
import type { BattleEntity } from './entity';
import { createGates, isShut } from './gates';
import { applyCommand, orderUnits } from './orders';
import {
  createSiege,
  createSiegeSystem,
  rammingSpot,
  type StructureHit,
} from './siege';
import { createStructures, type SavedStructure } from './structures';
import { BATTLE_TICK_SECONDS } from './projectiles';
import { battleTerrain, doorwayOn, passableOn } from './terrain';
import { draculaUnitRules, RAM_HIT_FRAME, STRIKE_RULES } from './unit-rules';

/** The fortification of Fagaras on county tile (20, 20), 11x11 tiles: gate doors at (24..26, 29), the wall over them at row 28. */
const FORT = buildingOf(2, 0);
/** A cell of the gate's doors, of the wall over them, of the west wall and of the courtyard. */
const DOORS = { x: 51, y: 58 };
const OVER_GATE = { x: 51, y: 56 };
const WEST_WALL = { x: 40, y: 50 };
const COURTYARD = { x: 51, y: 52 };

const setup = (
  owner: 0 | 1 = 1,
  {
    resume,
    rand = () => 0.5,
    building = FORT,
  }: {
    resume?: SavedStructure[];
    rand?: () => number;
    building?: Building;
  } = {}
) => {
  const county = countyWith([building]);
  const { map } = county;
  const world = createWorld<BattleEntity>();
  const onChange = vi.fn();
  const structures = createStructures({ ...county, resume, onChange });
  const gates = createGates({
    map,
    world,
    found: county.gates,
    stateOf: (g) => structures.state(g.tiles[0].x, g.tiles[0].y) ?? 0,
    owner,
  });
  const passable = passableOn(map);
  const doorway = doorwayOn(map);
  const rules = draculaUnitRules(battleTerrain(map));
  const siege = createSiege({
    world,
    rules,
    structures,
    gates,
    passable,
    doorway,
  });
  const add = (kind: Kind, side: 0 | 1, at: Point, accuracy = 100) => {
    const u = testUnit(
      side,
      at.x * CELL_PX + CELL_PX / 2,
      at.y * CELL_PX + CELL_PX / 2,
      { attack: 15, accuracy, range: kind === 5 ? 0 : 12, speed: 5 }
    );
    u.unit!.type = kind;
    return world.add({ ...u, kind });
  };
  const hits: StructureHit[] = [];
  /** Runs the battle until `done`, at most `seconds`. Returns whether it got there. */
  const run = (seconds: number, done: () => boolean = () => false) => {
    const events: UnitEvent[] = [];
    for (let t = 0; t < seconds; t += 0.05) {
      strikeSystem(
        world,
        0.05,
        rules,
        STRIKE_RULES,
        passable,
        doorway,
        undefined,
        rand,
        events
      );
      movementSystem(world, 0.05, rules, passable, doorway);
      combatSystem(world, 0.05, rules, rand, events);
      hits.push(...siege.land(events));
      events.length = 0;
      if (done()) return true;
    }
    return false;
  };
  const stateAt = (c: Point) => structures.state(c.x >> 1, c.y >> 1);
  return {
    ...county,
    map,
    world,
    rules,
    passable,
    doorway,
    structures,
    gates,
    siege,
    add,
    hits,
    run,
    stateAt,
  };
};

const pixel = (c: Point) => ({ x: c.x * CELL_PX + 5, y: c.y * CELL_PX + 5 });

describe('siege targeting', () => {
  it('is for juggernauts, catapults and cannons only', () => {
    const { siege, add } = setup();
    for (const kind of [0, 1, 2, 3, 4, 5, 6, 7] as Kind[]) {
      const u = add(kind, 0, { x: 30, y: 64 });
      const can = kind >= 5;
      for (const cell of [DOORS, OVER_GATE]) {
        expect(siege.canStrike(u, cell)).toBe(can);
        expect(siege.aimAt(pixel(cell), [u])).toEqual(can ? cell : undefined);
      }
      // A juggernaut rams only a gate, never a wall.
      const wall = kind >= 6;
      expect(siege.canStrike(u, WEST_WALL)).toBe(wall);
      expect(siege.order([u], WEST_WALL)).toBe(wall);
      expect(!!u.strike).toBe(wall);
    }
  });

  it('never has a juggernaut ram a wall in the way of a gate', () => {
    const { siege, add } = setup();
    const ram = add(5, 0, { x: 30, y: 64 });
    expect(siege.aimAt(pixel(WEST_WALL), [ram])).toBeUndefined();
  });

  it('leaves the open ground, the courtyard and its houses, and our own castle alone', () => {
    const { siege, add } = setup();
    const cannon = add(7, 0, { x: 30, y: 64 });
    expect(siege.canStrike(cannon, { x: 10, y: 10 })).toBe(false);
    expect(siege.canStrike(cannon, COURTYARD)).toBe(false);
    expect(siege.canStrike(cannon, { x: 48, y: 46 })).toBe(false); // a house
    const own = setup(0);
    const ours = own.add(7, 0, { x: 30, y: 64 });
    expect(own.siege.canStrike(ours, WEST_WALL)).toBe(false);
    expect(own.siege.aimAt(pixel(WEST_WALL), [ours])).toBeUndefined();
    expect(own.siege.order([ours], WEST_WALL)).toBe(false);
  });

  it('attacks our own castle only when the order is forced, and keeps at it', () => {
    const own = setup(0);
    const ours = own.add(7, 0, { x: 30, y: 64 });
    const sword = own.add(0, 0, { x: 30, y: 66 });
    expect(own.siege.canStrike(ours, WEST_WALL, true)).toBe(true);
    expect(own.siege.aimAt(pixel(WEST_WALL), [ours], true)).toEqual(WEST_WALL);
    expect(own.siege.order([ours, sword], WEST_WALL, true)).toBe(true);
    expect(ours.strike).toEqual({ cell: WEST_WALL, forced: true });
    expect(sword.strike).toBeUndefined();
    own.siege.land([]);
    expect(ours.strike).toBeDefined();
  });

  it('gives the order to the siege equipment of a group and leaves the rest be', () => {
    const { siege, add } = setup();
    const sword = add(0, 0, { x: 30, y: 60 });
    sword.hold = true;
    const cannon = add(7, 0, { x: 30, y: 64 });
    cannon.hold = true;
    cannon.target = sword;
    expect(siege.order([sword, cannon], WEST_WALL)).toBe(true);
    expect(sword).toMatchObject({ hold: true });
    expect(sword.strike).toBeUndefined();
    expect(cannon.strike).toEqual({ cell: WEST_WALL });
    expect(cannon.target).toBeUndefined();
    expect(cannon.hold).toBe(false);
  });

  it('sends a juggernaut clicked anywhere on the gate at its doors', () => {
    const { siege, gates, add } = setup();
    const ram = add(5, 0, { x: 51, y: 66 });
    expect(siege.order([ram], OVER_GATE)).toBe(true);
    expect(gates.list[0].cells).toContainEqual(ram.strike!.cell);
  });

  it('has a juggernaut take the first gate in the way of one it cannot get to', () => {
    const { siege, gates, add } = setup(1, { building: buildingOf(3, 2) });
    const inner = gates.list.findIndex((g) => g.cells[0].y < 2 * (20 + 30));
    const outer = gates.list[1 - inner].cells;
    const door = gates.list[inner].cells[0];
    const ram = add(5, 0, { x: door.x, y: outer[0].y + 12 });
    expect(siege.order([ram], door)).toBe(true);
    expect(outer).toContainEqual(ram.strike!.cell);
  });

  it('ends with any other order', () => {
    const { siege, add, map } = setup();
    const cannon = add(7, 0, { x: 30, y: 64 });
    const ordered = () => {
      siege.order([cannon], WEST_WALL);
      expect(cannon.strike).toBeDefined();
    };
    for (const c of ['stop', 'guard'] as const) {
      ordered();
      applyCommand(c, [cannon], () => {});
      expect(cannon.strike).toBeUndefined();
    }
    ordered();
    const ground = { map, passable: passableOn(map) };
    orderUnits([cannon], pixel({ x: 20, y: 64 }), undefined, null, ground);
    expect(cannon.strike).toBeUndefined();
  });
});

describe('breaking a castle', () => {
  it('has a juggernaut walk up to the gate, ram it open and stop there', () => {
    const { siege, gates, map, add, hits, run, stateAt } = setup();
    const ram = add(5, 0, { x: 51, y: 68 });
    siege.order([ram], DOORS);
    expect(isShut(gates.list[0])).toBe(true);
    expect(run(60, () => !ram.strike)).toBe(true);
    // 15 + 3 + 1 a blow: 255 falls to 180 or less with the fourth.
    expect(hits).toHaveLength(4);
    expect(hits.map((h) => h.gateBroken)).toEqual([false, false, false, true]);
    expect(stateAt(DOORS)).toBe(1);
    expect(isShut(gates.list[0])).toBe(false);
    for (const c of gates.list[0].cells) {
      expect(isBlocked(map, c.x, c.y)).toBe(false);
    }
    expect(siege.canStrike(ram, DOORS)).toBe(false);
    expect(siege.aimAt(pixel(DOORS), [ram])).toBeUndefined();
  });

  it('rams a gate from in front of its doors, where the siege AI puts it', () => {
    const { siege, gates, add, rules, run, structures, world } = setup();
    const gate = gates.list[0];
    // The EXE's corner of the gate block: the gate site (+0x2740) from the
    // building's origin, in cells (FUN_00408640). The AI sends the ram to
    // (2, 3) from it and rams (2, 2) (FUN_0040d3d0).
    const corner = { x: 2 * (FORT.x + 4), y: 2 * (FORT.y + 8) };
    expect(rammingSpot(gate)).toEqual({ x: corner.x + 2, y: corner.y + 3 });
    expect(gate.cells[0]).toEqual({ x: corner.x + 2, y: corner.y + 2 });

    for (const start of [
      { x: 51, y: 68 },
      { x: 44, y: 66 },
      { x: 58, y: 66 },
    ]) {
      const ram = add(5, 0, start);
      siege.order([ram], OVER_GATE);
      expect(ram.strike).toMatchObject({
        cell: gate.cells[0],
        from: rammingSpot(gate),
      });
      run(30, () => !ram.path?.length && !ram.unit!.moving && !!ram.cooldown);
      const at = {
        x: Math.floor(ram.position!.x / CELL_PX),
        y: Math.floor(ram.position!.y / CELL_PX),
      };
      expect(at).toEqual({ x: 50, y: 59 });
      // Its cells are the two under the doors and the two under those: none
      // of the door cells (row 58).
      for (const c of gate.cells) expect(c.y).toBeLessThan(at.y);
      // Drawn on the middle of its cells: the middle of the gate, on the
      // edge of the doors' tile row and the one before it.
      expect(footprintCentre(rules, ram)).toEqual({
        x: 1020,
        y: 30 * TILE_PX,
      });
      expect(structures.state(25, 29)).toBe(0);
      ram.health!.hp = 0;
      world.remove(ram);
    }
  });

  it('rams with the frames of the original, the blow landing on frame 4', () => {
    const { siege, world, add, rules, run, passable, doorway } = setup();
    const ram = add(5, 0, { x: 51, y: 68 });
    ram.stats!.range = 2; // the juggernaut's: 2 * 0x492518[5]
    siege.order([ram], DOORS);
    // Walk up first.
    run(30, () => !ram.path?.length && !ram.unit!.moving);
    // The EXE's frame counts of the juggernaut (FUN_00454a00): walk 6, ram 8.
    const framesOf = (_: number, anim: Anim) => (anim === Anim.Attack ? 8 : 6);
    const dt = 0.01;
    const steps: {
      fire: boolean;
      land: boolean;
      anim: Anim;
      frame: number;
    }[] = [];
    for (let t = 0; t < 30 && ram.strike; t += dt) {
      const events: UnitEvent[] = [];
      const rand = () => 0.5;
      strikeSystem(
        world,
        dt,
        rules,
        STRIKE_RULES,
        passable,
        doorway,
        undefined,
        rand,
        events
      );
      movementSystem(world, dt, rules, passable, doorway);
      combatSystem(world, dt, rules, rand, events);
      const fire = events.find((e) => e.kind === 'fire' && e.type === 5);
      if (fire) expect(combatSound(fire)).toBe(SFX.juggernaut);
      siege.land(events);
      animationSystem(world, dt, rules, framesOf, () => undefined);
      steps.push({
        fire: !!fire,
        land: events.some((e) => e.kind === 'land' && e.strike !== undefined),
        anim: ram.unit!.anim,
        frame: ram.unit!.frame,
      });
    }
    const fires = steps.flatMap((s, i) => (s.fire ? [i] : []));
    const lands = steps.flatMap((s, i) => (s.land ? [i] : []));
    expect(fires).toHaveLength(4);
    expect(lands).toHaveLength(4);
    // Each blow starts on frame 0 with the ram's sound, one frame a tick.
    const tick = Math.round(BATTLE_TICK_SECONDS / dt);
    for (const i of fires) {
      expect(steps[i]).toMatchObject({ anim: Anim.Attack, frame: 0 });
      const last = i === fires.at(-1) ? RAM_HIT_FRAME - 1 : 7;
      for (let f = 0; f <= last; f++) {
        expect(steps[i + f * tick].frame).toBe(f);
      }
    }
    // It lands as frame 4 shows; the last one broke the gate, and the ram
    // stood at once.
    for (const i of lands.slice(0, -1)) {
      expect(steps[i]).toMatchObject({
        anim: Anim.Attack,
        frame: RAM_HIT_FRAME,
      });
    }
    expect(RAM_HIT_FRAME).toBe(4);
    expect(steps.at(-1)).toMatchObject({ anim: Anim.Walk, frame: 0 });
    // Between blows it rests on the last frame.
    const rest = steps.slice(fires[0] + 8 * tick, fires[1]);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every((s) => s.anim === Anim.Attack && s.frame === 7)).toBe(
      true
    );
  });

  it('has artillery fire from its range until the tile is rubble one can walk over', () => {
    const { siege, map, add, hits, run, stateAt } = setup();
    const from = { x: 30, y: 50 };
    const cannon = add(7, 0, from);
    expect(isBlocked(map, WEST_WALL.x, WEST_WALL.y)).toBe(true);
    siege.order([cannon], WEST_WALL);
    run(60, () => stateAt(WEST_WALL) === 1);
    expect(isBlocked(map, WEST_WALL.x, WEST_WALL.y)).toBe(true); // damaged: still a wall
    expect(cannon.strike).toBeDefined();
    expect(run(60, () => !cannon.strike)).toBe(true);
    expect(stateAt(WEST_WALL)).toBe(2);
    expect(hits).toHaveLength(14); // 19 a shot
    expect(hits.map((h) => h.destroyed).lastIndexOf(true)).toBe(13);
    expect(isBlocked(map, WEST_WALL.x, WEST_WALL.y)).toBe(false);
    // It never had to move.
    expect(cannon.position).toEqual({
      x: from.x * CELL_PX + 10,
      y: from.y * CELL_PX + 10,
    });
  });

  it('takes the bonus of a destroyed tower from the units on it', () => {
    const { structures, map, add } = setup();
    const { elevated } = battleTerrain(map);
    // A corner tower's inside, at the fort's top left.
    const tile = [...Array(121).keys()]
      .map((i) => ({ x: 20 + (i % 11), y: 20 + Math.floor(i / 11) }))
      .find(
        (t) => structures.state(t.x, t.y) === 0 && elevated(2 * t.x, 2 * t.y)
      )!;
    const bow = add(1, 1, { x: 2 * tile.x, y: 2 * tile.y });
    const rules = draculaUnitRules(battleTerrain(map));
    expect(
      map.cells[2 * tile.x * 256 + 2 * tile.y] & CELL_ELEVATED
    ).toBeTruthy();
    expect(rules.terrain.elevated(2 * tile.x, 2 * tile.y)).toBe(true);
    structures.hit(tile.x, tile.y, 255);
    expect(structures.state(tile.x, tile.y)).toBe(2);
    expect(rules.terrain.elevated(2 * tile.x, 2 * tile.y)).toBe(false);
    expect(isBlocked(map, 2 * tile.x, 2 * tile.y)).toBe(false);
    expect(bow.health!.hp).toBe(20); // the fall itself hurts nobody
  });

  it('puts a missed shot where it lands: a cell off, here on the next tile', () => {
    const { siege, add, structures, run } = setup(1, { rand: () => 0.999 });
    const cannon = add(7, 0, { x: 30, y: 51 }, 50);
    siege.order([cannon], { x: 40, y: 51 });
    run(1);
    expect(structures.save()).toEqual([[20, 26, 255 - (15 + 5 + 1)]]);
  });

  it('only counts shots meant for structures', () => {
    const { siege, structures } = setup();
    const at = { x: 20 * TILE_PX + 5, y: 25 * TILE_PX + 5 };
    expect(siege.land([{ kind: 'land', type: 7, ...at }])).toEqual([]);
    expect(structures.save()).toEqual([]);
    siege.land([{ kind: 'land', type: 7, ...at, strike: 30 }]);
    expect(structures.save()).toEqual([[20, 25, 225]]);
  });

  it('comes back from a save as it was', () => {
    const first = setup();
    first.structures.hit(25, 29, 80);
    first.structures.hit(20, 25, 255);
    const saved = JSON.parse(
      JSON.stringify(first.structures.save())
    ) as SavedStructure[];
    const back = setup(1, { resume: saved });
    expect(back.map.cells).toEqual(first.map.cells);
    expect(back.structures.save()).toEqual(saved);
    expect(isShut(back.gates.list[0])).toBe(false);
    expect(back.stateAt(WEST_WALL)).toBe(2);
  });
});

describe('the enemy at our gate', () => {
  it('attacks it with its siege equipment, while the others wait before it', () => {
    const { gates, siege, world, add } = setup(0);
    const ram = add(5, 1, { x: 51, y: 70 });
    const cannon = add(7, 1, { x: 20, y: 70 });
    const sword = add(0, 1, { x: 30, y: 70 });
    const near = add(0, 1, { x: 51, y: 61 });
    const busy = add(0, 1, { x: 30, y: 72 });
    busy.flee = { x: 0, y: 0 };
    const ours = add(5, 0, { x: 30, y: 74 });
    const system = createSiegeSystem(gates, siege);
    system(world, 1);
    expect(ram.strike).toBeUndefined();
    system(world, 1);
    expect(gates.list[0].cells).toContainEqual(ram.strike?.cell);
    expect(gates.list[0].cells).toContainEqual(cannon.strike?.cell);
    expect(sword.strike).toBeUndefined();
    const end = sword.path!.at(-1)!;
    expect(Math.hypot(end.x - 51, end.y - 59)).toBeLessThan(5);
    for (const u of [near, busy, ours]) {
      expect(u.path).toBeUndefined();
      expect(u.strike).toBeUndefined();
    }
  });

  it('goes quiet once the gate is broken', () => {
    const { gates, siege, world, structures, add } = setup(0);
    const ram = add(5, 1, { x: 51, y: 70 });
    structures.hit(25, 29, 80);
    createSiegeSystem(gates, siege)(world, 2);
    expect(ram.strike).toBeUndefined();
    expect(ram.path).toBeUndefined();
  });
});
