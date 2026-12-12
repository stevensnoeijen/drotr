import { describe, expect, it } from 'vitest';

import { testUnit, testUnitRules } from '~/test/unit-fixtures';

import { createWorld } from '../ecs/world';
import type { Point } from '../grid/pathfinding';
import type { UnitEntity } from './entity';
import {
  canReachStructure,
  cellsBetween,
  strikeSystem,
  type StrikeRules,
} from './strike';
import {
  combatSystem,
  movementSystem,
  targetingSystem,
  type UnitEvent,
} from './systems';

const rules = testUnitRules({
  projectileKind: (type) => (type === 7 ? 'ball' : undefined),
});
const px = (c: number) => c * 20 + 10;
/** Melee range for type 5, else the range stat; every hit does its attack stat. */
const strike: StrikeRules = {
  reach: (e) => (e.unit!.type === 5 ? 1 : e.stats!.range),
  damage: (e) => e.stats!.attack,
};
/** An endless wall along x = 50. */
const passable = (x: number, y: number) =>
  x >= 0 && y >= 0 && x < 256 && y < 256 && x !== 50;

const gun = (cx: number, cy: number, type = 7): UnitEntity => {
  const u = testUnit(0, px(cx), px(cy), { range: 7, attack: 30 });
  u.unit!.type = type;
  return u;
};

const run = (
  units: UnitEntity[],
  seconds: number,
  opts: { rand?: () => number; ground?: typeof passable } = {}
) => {
  const world = createWorld<UnitEntity>();
  const added = units.map((u) => world.add(u));
  const events: UnitEvent[] = [];
  const ground = opts.ground ?? passable;
  const rand = opts.rand ?? (() => 0);
  for (let t = 0; t < seconds; t += 0.05) {
    targetingSystem(world, rules, 0.05);
    strikeSystem(
      world,
      0.05,
      rules,
      strike,
      ground,
      undefined,
      undefined,
      rand,
      events
    );
    movementSystem(world, 0.05, rules, ground);
    combatSystem(world, 0.05, rules, rand, events);
  }
  return { world, units: added, events };
};
const cellOf = (u: UnitEntity): Point => ({
  x: Math.floor(u.position!.x / 20),
  y: Math.floor(u.position!.y / 20),
});
const landings = (events: UnitEvent[]) =>
  events.filter((e) => e.kind === 'land');

describe('strikeSystem', () => {
  it('measures from the nearest cell a unit covers', () => {
    const big = gun(0, 0);
    expect(cellsBetween(rules, big, { x: 47, y: 10 }, { x: 50, y: 10 })).toBe(
      2
    );
    expect(cellsBetween(rules, big, { x: 52, y: 10 }, { x: 50, y: 15 })).toBe(
      4
    );
  });

  it('walks a ranged unit into range and no further, then fires at the cell', () => {
    const u = gun(30, 20);
    u.strike = { cell: { x: 50, y: 20 } };
    const { events } = run([u], 12);
    expect(cellOf(u)).toEqual({ x: 42, y: 20 });
    const hits = landings(events);
    expect(hits.length).toBeGreaterThan(1);
    expect(hits[0]).toMatchObject({
      type: 7,
      shot: 'ball',
      x: px(50),
      y: px(20),
      strike: 30,
    });
    expect(events.find((e) => e.kind === 'fire')!.dir).toBe(2);
    expect(u.strike).toBeDefined();
  });

  it('walks a close-up unit right up to the structure', () => {
    const u = gun(40, 20, 5);
    u.strike = { cell: { x: 50, y: 20 } };
    const { events } = run([u], 12);
    // Its footprint is two cells wide, so it stands at 48 and 49.
    expect(cellOf(u).x).toBe(48);
    expect(landings(events)[0]).toMatchObject({ type: 5, strike: 30 });
    expect(landings(events)[0].shot).toBeUndefined();
  });

  it('attacks from the spot its order gives, past nearer ones in reach', () => {
    const u = gun(40, 20, 5);
    // In reach from (48, 19) to (48, 21); it is to stand on (48, 21).
    u.strike = { cell: { x: 50, y: 20 }, from: { x: 48, y: 21 } };
    const { events } = run([u], 12);
    expect(cellOf(u)).toEqual({ x: 48, y: 21 });
    expect(landings(events)[0]).toMatchObject({ type: 5, strike: 30 });
  });

  it('makes do with the nearest spot when the given one is taken or out of the way', () => {
    const u = gun(40, 20, 5);
    u.strike = { cell: { x: 50, y: 20 }, from: { x: 48, y: 24 } };
    const sitter = testUnit(1, px(48), px(24));
    sitter.hold = true;
    run([u, sitter], 12);
    expect(cellOf(u).x).toBe(48);
    expect(cellOf(u).y).toBeLessThan(23);
    expect(u.strike).toMatchObject({ cell: { x: 50, y: 20 } });
    expect(u.strike!.from).toBeUndefined();

    // A spot on the far side of the wall: no way leads there.
    const v = gun(40, 20, 5);
    v.strike = { cell: { x: 50, y: 20 }, from: { x: 51, y: 20 } };
    run([v], 12);
    expect(cellOf(v).x).toBe(48);
    expect(v.strike!.from).toBeUndefined();
  });

  it('lands a miss a cell off, and still reports what it would do there', () => {
    const u = gun(43, 20);
    u.stats!.accuracy = 60;
    u.strike = { cell: { x: 50, y: 20 } };
    const { events } = run([u], 0.6, { rand: () => 0.99 });
    expect(landings(events)[0]).toMatchObject({
      x: px(51),
      y: px(21),
      strike: 30,
    });
  });

  it('leaves soldiers alone while it has a structure to attack', () => {
    const u = gun(43, 20);
    u.strike = { cell: { x: 50, y: 20 } };
    const foe = testUnit(1, px(41), px(20));
    foe.hold = true;
    run([u, foe], 3);
    expect(u.target).toBeUndefined();
    expect(u.strike).toBeDefined();
  });

  it('is given up for an enemy to attack', () => {
    const foe = testUnit(1, px(41), px(26));
    const fights = gun(43, 20);
    fights.strike = { cell: { x: 50, y: 20 } };
    fights.target = foe;
    run([fights, foe], 0.05);
    expect(fights.strike).toBeUndefined();
  });

  it('drops an order no way leads to', () => {
    const boxed = (x: number, y: number) => passable(x, y) && x !== 30;
    const u = gun(20, 20);
    u.strike = { cell: { x: 50, y: 20 } };
    expect(canReachStructure(u, { x: 50, y: 20 }, rules, strike, boxed)).toBe(
      false
    );
    expect(
      canReachStructure(u, { x: 50, y: 20 }, rules, strike, passable)
    ).toBe(true);
    run([u], 0.05, { ground: boxed });
    expect(u.strike).toBeUndefined();
  });

  it('queues for the only spot and takes it once it is free', () => {
    // A corridor two cells wide: one close-up unit fits at its end.
    const corridor = (x: number, y: number) =>
      passable(x, y) && (y === 20 || y === 21);
    const first = gun(48, 20, 5);
    const second = gun(38, 20, 5);
    first.strike = { cell: { x: 50, y: 20 } };
    second.strike = { cell: { x: 50, y: 20 } };
    const { world } = run([first, second], 6, { ground: corridor });
    expect(cellOf(second).x).toBeLessThanOrEqual(46);
    expect(cellOf(second).x).toBeGreaterThan(40);
    expect(second.strike).toBeDefined();
    world.remove(first);
    run([second], 4, { ground: corridor });
    expect(cellOf(second).x).toBe(48);
  });

  it('ends with the unit', () => {
    const u = gun(43, 20);
    u.strike = { cell: { x: 50, y: 20 } };
    const foe = testUnit(1, px(42), px(20), { attack: 999 });
    run([u, foe], 1);
    expect(u.dying).toBeDefined();
    expect(u.strike).toBeUndefined();
  });

  it('kills a unit whose weapon misfires, without a shot', () => {
    const world = createWorld<UnitEntity>();
    const misfiring = testUnitRules({ misfires: () => true });
    const atWall = world.add(gun(43, 20));
    atWall.strike = { cell: { x: 50, y: 20 } };
    const atFoe = world.add(gun(30, 20));
    atFoe.target = world.add(testUnit(1, px(33), px(20), { hp: 50 }));
    const events: UnitEvent[] = [];
    const rand = () => 0;
    strikeSystem(
      world,
      0.05,
      misfiring,
      strike,
      passable,
      undefined,
      undefined,
      rand,
      events
    );
    combatSystem(world, 0.05, misfiring, rand, events);
    for (const u of [atWall, atFoe]) expect(u.dying).toBeDefined();
    expect([...world.with('projectile')]).toEqual([]);
    expect(events.map((e) => e.kind)).toEqual([
      'misfire',
      'death',
      'misfire',
      'death',
    ]);
  });
});
