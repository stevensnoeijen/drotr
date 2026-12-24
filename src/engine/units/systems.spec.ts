import { describe, expect, it } from 'vitest';

import { testUnit as unit, testUnitRules } from '~/test/unit-fixtures';

import { createWorld } from '../ecs/world';
import { Anim, directionFor, type UnitEntity } from './entity';
import {
  animationSystem,
  combatSystem,
  missLanding,
  movementSystem,
  sideCount,
  targetingSystem,
  type UnitEvent,
} from './systems';

const open = () => true;
const rules = testUnitRules();
/** Long enough for every unit to have had its turn to look. */
const SCAN = rules.scanFrames * rules.frameSeconds;
const noFrames = () => 0;

describe('battle systems', () => {
  it('walks a route leg after leg and ends on the last point', () => {
    const w = createWorld<UnitEntity>();
    const a = w.add({
      ...unit(0, 10, 10),
      path: [{ x: 3, y: 0 }],
      forcedMove: true,
      route: [
        { x: 3, y: 3 },
        { x: 0, y: 3 },
      ],
    });
    for (let i = 0; i < 600; i++) movementSystem(w, 0.05, rules, open);
    expect([
      Math.floor(a.position!.x / 20),
      Math.floor(a.position!.y / 20),
    ]).toEqual([0, 3]);
    expect(a.route).toBeUndefined();
    expect(a.forcedMove).toBe(false);
  });

  it('takes on the enemy of an attack leg, skipping one already dead', () => {
    const w = createWorld<UnitEntity>();
    const dead = w.add({ ...unit(1, 50, 50), health: { hp: 0, max: 10 } });
    const foe = w.add(unit(1, 70, 70));
    const a = w.add({
      ...unit(0, 10, 10),
      route: [
        { x: 2, y: 2, target: dead },
        { x: 3, y: 3, target: foe },
        { x: 0, y: 3 },
      ],
    });
    movementSystem(w, 0.05, rules, open);
    expect(a.target).toBe(foe);
    expect(a.ordered).toBe(true);
    expect(a.route).toEqual([{ x: 0, y: 3 }]);
    foe.health!.hp = 0;
    a.target = undefined;
    movementSystem(w, 0.05, rules, open);
    expect(a.path!.at(-1)).toEqual({ x: 0, y: 3 });
    expect(a.forcedMove).toBe(true);
    expect(a.route ?? []).toEqual([]);
  });

  it('never walks through blocked cells when chasing', () => {
    const wall = (x: number, y: number) => !(x === 3 && y < 20);
    const w = createWorld<UnitEntity>();
    const a = w.add(unit(0, 1 * 20 + 10, 2 * 20 + 10));
    a.target = w.add(unit(1, 6 * 20 + 10, 2 * 20 + 10));
    for (let i = 0; i < 400; i++) {
      movementSystem(w, 0.05, rules, wall);
      expect(
        wall(Math.floor(a.position!.x / 20), Math.floor(a.position!.y / 20))
      ).toBe(true);
    }
  });

  it('never puts two units in the same cell', () => {
    const w = createWorld<UnitEntity>();
    const a = w.add({
      ...unit(0, 10, 10),
      path: [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 3, y: 0 },
      ],
    });
    // A foe: friends that meet head-on would swap cells instead.
    const b = w.add({
      ...unit(1, 70, 10),
      path: [
        { x: 2, y: 0 },
        { x: 1, y: 0 },
        { x: 0, y: 0 },
      ],
    });
    const cell = (e: UnitEntity) => [
      Math.floor(e.position!.x / 20),
      Math.floor(e.position!.y / 20),
    ];
    for (let i = 0; i < 200; i++) {
      movementSystem(w, 0.03, rules, open);
      expect(cell(a)).not.toEqual(cell(b));
    }
  });

  it('waits for a friend walking on ahead instead of going round it', () => {
    const w = createWorld<UnitEntity>();
    // The leader crawls at 2 px/s and takes 5 s to leave its cell; the
    // follower right behind it keeps to its path however long that is.
    const row = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: 0 }));
    const leader = w.add({ ...unit(0, 50, 10), path: row(3, 6) });
    leader.stats!.speed = -2;
    const follower = w.add({ ...unit(0, 30, 10), path: row(2, 5) });
    for (let t = 0; t < 4.5; t += 0.05) movementSystem(w, 0.05, rules, open);
    expect(follower.path).toEqual(row(2, 5));
    expect(follower.position).toEqual({ x: 30, y: 10 });
    for (let t = 0; t < 45; t += 0.05) {
      movementSystem(w, 0.05, rules, open);
      expect(follower.position!.y).toBe(10);
    }
    expect(leader.position).toEqual({ x: 130, y: 10 });
    expect(follower.position).toEqual({ x: 110, y: 10 });
  });

  it('swaps two walking friends that want each other’s cells, neither going round', () => {
    const w = createWorld<UnitEntity>();
    const a = w.add({
      ...unit(0, 30, 50),
      path: [2, 3, 4].map((x) => ({ x, y: 2 })),
    });
    const b = w.add({
      ...unit(0, 50, 50),
      path: [1, 0].map((x) => ({ x, y: 2 })),
    });
    movementSystem(w, 0.05, rules, open);
    expect(a.unit!.moving && b.unit!.moving).toBe(true);
    for (let t = 0; t < 5; t += 0.05) {
      movementSystem(w, 0.05, rules, open);
      expect([a.position!.y, b.position!.y]).toEqual([50, 50]);
    }
    expect(a.position).toEqual({ x: 90, y: 50 });
    expect(b.position).toEqual({ x: 10, y: 50 });
  });

  it('does not swap a 2x2 unit with a one-cell one: they would overlap', () => {
    const w = createWorld<UnitEntity>();
    // A knight on (1..2, 2..3) stepping right, a one-cell friend on (3, 2)
    // stepping left into the knight's cells.
    const knight = w.add({ ...unit(0, 30, 50), path: [{ x: 2, y: 2 }] });
    knight.unit!.type = 3;
    const small = w.add({ ...unit(0, 70, 50), path: [{ x: 2, y: 2 }] });
    movementSystem(w, 0.05, rules, open);
    expect(knight.position).toEqual({ x: 30, y: 50 });
    expect(small.position).toEqual({ x: 70, y: 50 });
  });

  it('does not lock up a ring of friends that each want the next one’s cell', () => {
    const w = createWorld<UnitEntity>();
    const ring = [
      [1, 1],
      [2, 1],
      [2, 2],
      [1, 2],
    ];
    const units = ring.map(([x, y], i) => {
      const [nx, ny] = ring[(i + 1) % 4];
      return w.add({
        ...unit(0, x * 20 + 10, y * 20 + 10),
        path: [
          { x: nx, y: ny },
          { x: 10, y: 3 + 3 * i },
        ],
      });
    });
    // The second step is far off: only a unit that found its own way gets there cell by cell.
    for (let t = 0; t < 12; t += 0.05) movementSystem(w, 0.05, rules, open);
    units.forEach((u, i) =>
      expect(u.position).toEqual({ x: 210, y: 70 + 60 * i })
    );
  });

  describe('an idle friend in the way', () => {
    // A corridor three cells wide, rows 0..2; the walker heads along row 1.
    const corridor = (_: number, y: number) => y >= 0 && y <= 2;
    const row = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y: 1 }));

    it('steps one cell aside, and back once the walker, who keeps to its path, is past', () => {
      const w = createWorld<UnitEntity>();
      const friend = w.add(unit(0, 70, 30));
      const walker = w.add({ ...unit(0, 50, 30), path: row(3, 8) });
      movementSystem(w, 0.05, rules, corridor);
      expect(friend.path).toEqual([
        { x: 3, y: 0 },
        { x: 3, y: 1 },
      ]);
      let aside = false;
      for (let t = 0; t < 6; t += 0.05) {
        movementSystem(w, 0.05, rules, corridor);
        expect(walker.position!.y).toBe(30);
        aside ||= friend.position!.y === 10;
      }
      expect(aside).toBe(true);
      expect(walker.position).toEqual({ x: 170, y: 30 });
      expect(friend.position).toEqual({ x: 70, y: 30 });
      expect(friend.path).toEqual([]);
    });

    it('steps back past the walker when the cells beside it are taken', () => {
      const w = createWorld<UnitEntity>();
      w.add(unit(0, 70, 10));
      w.add(unit(0, 70, 50));
      const friend = w.add(unit(0, 70, 30));
      w.add({ ...unit(0, 50, 30), path: row(3, 8) });
      movementSystem(w, 0.05, rules, corridor);
      expect(friend.path![0]).toEqual({ x: 2, y: 2 });
    });

    it.each([
      ['holds its post', { hold: true }],
      ['fights an enemy in reach', { target: unit(1, 90, 10) }],
      ['strikes a wall', { strike: { cell: { x: 9, y: 9 } } }],
    ])('stays put when it %s', (_, extra: Partial<UnitEntity>) => {
      const w = createWorld<UnitEntity>();
      const friend = w.add({ ...unit(0, 70, 30), ...extra });
      w.add({ ...unit(0, 50, 30), path: row(3, 8) });
      movementSystem(w, 0.05, rules, corridor);
      expect(friend.path).toBeUndefined();
      expect(friend.position).toEqual({ x: 70, y: 30 });
    });

    it('is not pushed off the walker’s goal: the walker picks another', () => {
      const w = createWorld<UnitEntity>();
      const friend = w.add(unit(0, 70, 30));
      const walker = w.add({ ...unit(0, 50, 30), path: row(3, 3) });
      movementSystem(w, 0.05, rules, corridor);
      expect(friend.path).toBeUndefined();
      expect(walker.path?.at(-1)).not.toEqual({ x: 3, y: 1 });
    });

    it('gives up stepping back when a unit has stopped on its cell', () => {
      const w = createWorld<UnitEntity>();
      // Stepped aside from (3, 1) to (3, 0); another unit stopped on (3, 1).
      w.add(unit(0, 70, 30));
      const friend = w.add({
        ...unit(0, 70, 10),
        path: [{ x: 3, y: 1 }],
        stepBack: { x: 3, y: 1 },
      });
      movementSystem(w, 0.05, rules, corridor);
      expect(friend.path).toEqual([]);
      expect(friend.held).toBe(false);
      expect(friend.stepBack).toBeUndefined();
      // One walking past it waits for, and steps back after.
      const w2 = createWorld<UnitEntity>();
      w2.add({ ...unit(0, 70, 30), path: row(4, 8) });
      const back = w2.add({
        ...unit(0, 70, 10),
        path: [{ x: 3, y: 1 }],
        stepBack: { x: 3, y: 1 },
      });
      for (let t = 0; t < 2; t += 0.05) {
        movementSystem(w2, 0.05, rules, corridor);
      }
      expect(back.position).toEqual({ x: 70, y: 30 });
    });

    it('does not step into a wall corner or off the corridor', () => {
      // A one-cell corridor: no room to step aside.
      const w = createWorld<UnitEntity>();
      const friend = w.add(unit(0, 70, 30));
      w.add({ ...unit(0, 50, 30), path: row(3, 8) });
      movementSystem(w, 0.05, rules, (_, y) => y === 1);
      expect(friend.path).toBeUndefined();
    });
  });

  it('goes round a friend that holds its post in its way', () => {
    const w = createWorld<UnitEntity>();
    w.add({ ...unit(0, 30, 10), hold: true });
    const walker = w.add({
      ...unit(0, 10, 10),
      path: [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
    });
    // At once: its next frame has a way round.
    movementSystem(w, 0.05, rules, open);
    expect(walker.path!.length).toBeGreaterThan(1);
    expect(walker.path![0]).not.toEqual({ x: 1, y: 0 });
    for (let t = 0; t < 2.9; t += 0.05) movementSystem(w, 0.05, rules, open);
    expect(walker.position).toEqual({ x: 50, y: 10 });
  });

  describe('with a rule for when to wait for room', () => {
    const cell = (e: UnitEntity) => [
      Math.floor(e.position!.x / 20),
      Math.floor(e.position!.y / 20),
    ];
    const at = (x: number, y: number, side: 0 | 1 = 0) =>
      unit(side, x * 20 + 10, y * 20 + 10);

    it('heads for the free cell fewest steps from a taken goal, not one behind a wall', () => {
      // A corridor on rows 2..4 between walls on rows 1 and 5; row 0 is
      // open, but on the other side of the wall.
      const ground = (_: number, y: number) => y !== 1 && y !== 5;
      const w = createWorld<UnitEntity>();
      const seen: number[] = [];
      const own = testUnitRules({
        waitForRoom: (_, __, room) => {
          seen.push(room);
          return false;
        },
      });
      // The goal and the cells round it on this side are taken; the
      // nearest free cells as the crow flies are behind the wall, on row 0.
      for (const [x, y] of [
        [5, 2],
        [4, 2],
        [6, 2],
        [4, 3],
        [5, 3],
        [6, 3],
      ]) {
        w.add(at(x, y));
      }
      w.add(at(3, 2, 1));
      const walker = w.add({
        ...at(2, 2),
        path: [3, 4, 5].map((x) => ({ x, y: 2 })),
      });
      movementSystem(w, 0.05, own, ground);
      expect(seen).toEqual([7]);
      expect(walker.path!.at(-1)).toEqual({ x: 7, y: 2 });
      expect(walker.path!.every((c) => c.y >= 2)).toBe(true);
    });

    it('waits for room when the rule says so, keeping its order', () => {
      const w = createWorld<UnitEntity>();
      const own = testUnitRules({ waitForRoom: () => true });
      w.add(at(3, 2, 1));
      const walker = w.add({ ...at(2, 2), path: [{ x: 3, y: 2 }] });
      movementSystem(w, 0.05, own, open);
      expect(walker.path).toEqual([{ x: 3, y: 2 }]);
      expect(walker.stuck).toBe(true);
    });

    it('walks back a goal that is no open ground, to the first cell that is', () => {
      const w = createWorld<UnitEntity>();
      const own = testUnitRules({ waitForRoom: () => false });
      w.add(at(3, 2, 1));
      const walker = w.add({
        ...at(2, 2),
        path: [3, 4, 5, 6].map((x) => ({ x, y: 2 })),
      });
      movementSystem(w, 0.05, own, (x) => x < 6);
      expect(walker.path!.at(-1)).toEqual({ x: 5, y: 2 });
    });

    it('keeps a boxed-in unit on its order, free to turn on an enemy, until there is room', () => {
      const w = createWorld<UnitEntity>();
      const own = testUnitRules({ waitForRoom: () => false });
      const ring = [-1, 0, 1].flatMap((dx) =>
        [-1, 0, 1]
          .filter((dy) => dx || dy)
          .map((dy) => w.add({ ...at(5 + dx, 5 + dy), hold: true }))
      );
      const walker: UnitEntity = w.add({
        ...at(5, 5),
        path: [6, 7, 8].map((x) => ({ x, y: 5 })),
        forcedMove: true,
        selected: true,
      });
      for (let i = 0; i < 40; i++) movementSystem(w, 0.05, own, open);
      expect(cell(walker)).toEqual([5, 5]);
      expect(walker).toMatchObject({ stuck: true, forcedMove: true });
      const foe = w.add(at(5, 8, 1));
      targetingSystem(w, own, own.scanFrames * 0.05);
      expect(walker.target).toBeUndefined();
      const other = { ...walker, selected: false };
      w.remove(walker);
      w.add(other);
      targetingSystem(w, own, own.scanFrames * 0.05);
      expect(other.target).toBe(foe);
      w.remove(other);
      w.add(walker);
      // One of them leaves: it walks on.
      w.remove(foe);
      w.remove(ring[3]);
      for (let i = 0; i < 200; i++) movementSystem(w, 0.05, own, open);
      expect(cell(walker)).toEqual([8, 5]);
      expect(walker.stuck).toBe(false);
    });

    it('waits when units shut the only way, and gives up when the ground does', () => {
      const own = testUnitRules({ waitForRoom: () => false });
      // A corridor along row 0, its goal far off; `shut` closes it behind
      // the unit in the way.
      const run = (shut: boolean) => {
        const w = createWorld<UnitEntity>();
        w.add(at(2, 0));
        const walker = w.add({
          ...at(1, 0),
          path: Array.from({ length: 20 }, (_, i) => ({ x: 2 + i, y: 0 })),
          forcedMove: true,
        });
        movementSystem(w, 0.05, own, (x, y) => y === 0 && !(shut && x === 4));
        return walker;
      };
      expect(run(false)).toMatchObject({ stuck: true, forcedMove: true });
      expect(run(true).path).toBeUndefined();
    });

    const knightAt = (x: number, y: number, path: [number, number][]) => {
      const k = w2.add({
        ...at(x, y),
        path: path.map(([px, py]) => ({ x: px, y: py })),
      });
      k.unit!.type = 3;
      return k;
    };
    let w2 = createWorld<UnitEntity>();

    it('of two 2x2 friends that each want a gap two cells wide, one steps aside and both get through', () => {
      const own = testUnitRules({ waitForRoom: () => false });
      // A wall along row 10 with a gap at x 9..10; both knights want to step
      // onto (9, 11) and through the gap, and neither has a way round.
      const wall = (x: number, y: number) => y !== 10 || x === 9 || x === 10;
      w2 = createWorld<UnitEntity>();
      const left = knightAt(8, 12, [
        [9, 11],
        [9, 10],
        [9, 9],
        [8, 8],
        [7, 7],
        [6, 6],
        [5, 5],
        [5, 4],
      ]);
      const right = knightAt(10, 12, [
        [9, 11],
        [9, 10],
        [9, 9],
        [10, 8],
        [11, 7],
        [12, 6],
        [13, 5],
        [13, 4],
      ]);
      for (let t = 0; t < 20; t += 0.05) {
        movementSystem(w2, 0.05, own, wall);
        // Never in each other's cells.
        const [l, r] = [cell(left), cell(right)];
        expect(Math.abs(l[0] - r[0]) < 2 && Math.abs(l[1] - r[1]) < 2).toBe(
          false
        );
      }
      expect(cell(left)).toEqual([5, 4]);
      expect(cell(right)).toEqual([13, 4]);
    });

    it('does not wait for room for ever when friends shut it out that wait too', () => {
      const own = testUnitRules({ waitForRoom: () => false });
      // A corridor two cells wide, rows 5..6: two knights meet head-on with
      // no room to step aside or go round.
      const corridor = (_: number, y: number) => y === 5 || y === 6;
      w2 = createWorld<UnitEntity>();
      const row5 = (from: number, to: number) =>
        Array.from(
          { length: Math.abs(to - from) + 1 },
          (_, i): [number, number] => [from + i * Math.sign(to - from), 5]
        );
      const east = knightAt(2, 5, row5(3, 15));
      const west = knightAt(12, 5, row5(11, 1));
      for (let t = 0; t < 5; t += 0.05) movementSystem(w2, 0.05, own, corridor);
      expect(east.stuck && west.stuck).toBe(true);
      for (let t = 0; t < 20; t += 0.05) {
        movementSystem(w2, 0.05, own, corridor);
      }
      // They gave up and ended their walks where they stand.
      for (const k of [east, west]) {
        expect(k.path).toEqual([]);
        expect(k.stuck).toBe(false);
      }
      expect(cell(west)[0] - cell(east)[0]).toBe(2);
    });

    it('starts a queued leg afresh after giving up waiting on the one before', () => {
      const own = testUnitRules({ waitForRoom: () => false });
      const w = createWorld<UnitEntity>();
      const u = w.add({
        ...at(0, 0),
        path: [],
        waitedForRoom: 1000,
        route: [{ x: 3, y: 0 }],
      });
      movementSystem(w, 0.05, own, open);
      expect(u.path?.at(-1)).toEqual({ x: 3, y: 0 });
      expect(u.waitedForRoom).toBeUndefined();
    });

    it('near its goal, settles for the nearest cell it can get to when units standing still shut it out', () => {
      const own = testUnitRules({ waitForRoom: () => false });
      // A corridor along row 0 with a friend standing in it that has no
      // room to step aside: the goal (5, 0) is 4 cells beyond it.
      const w = createWorld<UnitEntity>();
      w.add(at(2, 0));
      const walker = w.add({
        ...at(0, 0),
        path: [1, 2, 3, 4, 5].map((x) => ({ x, y: 0 })),
        forcedMove: true,
      });
      for (let i = 0; i < 40; i++)
        movementSystem(w, 0.05, own, (_, y) => y === 0);
      expect(cell(walker)).toEqual([1, 0]);
      expect(walker.path?.length).toBeFalsy();
      expect(walker.forcedMove).toBe(false);
    });

    it('keeps waiting for its free goal while its group walks on, and settles once it stops', () => {
      const own = testUnitRules({ waitForRoom: () => false });
      // As above, with a friend walking on in the open ground below x 10.
      const ground = (x: number, y: number) => y === 0 || x >= 10;
      const w = createWorld<UnitEntity>();
      w.add(at(2, 0));
      const walker = w.add({
        ...at(0, 0),
        path: [1, 2, 3, 4, 5].map((x) => ({ x, y: 0 })),
        forcedMove: true,
      });
      const friend = w.add({
        ...at(10, 2),
        path: Array.from({ length: 6 }, (_, i) => ({ x: 11 + i, y: 2 })),
      });
      for (let i = 0; i < 40; i++) movementSystem(w, 0.05, own, ground);
      expect(friend.path?.length).toBeTruthy();
      expect(walker.path?.at(-1)).toEqual({ x: 5, y: 0 });
      // The friend arrives: nobody near it moves, and it settles.
      for (let i = 0; i < 400; i++) movementSystem(w, 0.05, own, ground);
      expect(friend.path?.length).toBeFalsy();
      expect(cell(walker)).toEqual([1, 0]);
      expect(walker.path?.length).toBeFalsy();
    });
  });

  describe('cells to keep clear', () => {
    const gateway = (x: number, y: number) => x === 1 && y === 0;
    const cellOfU = (e: UnitEntity) => [
      Math.floor(e.position!.x / 20),
      Math.floor(e.position!.y / 20),
    ];

    it('has a unit standing idle on one walk off it to the nearest free cell', () => {
      const own = testUnitRules({ keepClear: gateway });
      const w = createWorld<UnitEntity>();
      const u = w.add(unit(0, 30, 10));
      for (let t = 0; t < 2; t += 0.05) movementSystem(w, 0.05, own, open);
      expect(gateway(cellOfU(u)[0], cellOfU(u)[1])).toBe(false);
      expect(u.path?.length).toBeFalsy();
      // One holding its post stays.
      const w2 = createWorld<UnitEntity>();
      const guard = w2.add({ ...unit(0, 30, 10), hold: true });
      movementSystem(w2, 0.05, own, open);
      expect(guard.path).toBeUndefined();
    });

    it('does not let a walker shut out near its goal settle on one', () => {
      const own = testUnitRules({
        waitForRoom: () => false,
        keepClear: gateway,
      });
      // As above: a corridor along row 0, a friend with no room to step
      // aside on (2, 0), the goal (5, 0) beyond it; (1, 0) is a gateway.
      const w = createWorld<UnitEntity>();
      w.add(unit(0, 50, 10));
      const walker = w.add({
        ...unit(0, 10, 10),
        path: [1, 2, 3, 4, 5].map((x) => ({ x, y: 0 })),
        forcedMove: true,
      });
      for (let i = 0; i < 60; i++) {
        movementSystem(w, 0.05, own, (_, y) => y === 0);
      }
      expect(cellOfU(walker)).toEqual([0, 0]);
      expect(walker.path?.length).toBeFalsy();
    });
  });

  it('keeps every cell of a large unit clear of others', () => {
    const w = createWorld<UnitEntity>();
    // A 2x2 knight on cells (0..1, 0..1) and a one-cell unit wanting (1, 1).
    const knight = w.add(unit(0, 10, 10));
    knight.unit!.type = 3;
    const small = w.add({ ...unit(0, 50, 50), path: [{ x: 1, y: 1 }] });
    movementSystem(w, 0.5, rules, open);
    expect(small.position).toEqual({ x: 50, y: 50 });
    expect(small.unit!.moving).toBe(false);
  });

  it('puts off new searches while the shared budget is spent', () => {
    const w = createWorld<UnitEntity>();
    const chaser = w.add(unit(0, 10, 10));
    chaser.target = w.add(unit(1, 400, 10));
    const runner = w.add(unit(0, 10, 200));
    runner.flee = { x: 0, y: 200 };
    const budget = { left: 0 };
    movementSystem(w, 0.05, rules, open, undefined, budget);
    // Both wait for a later step: the chaser keeps its target, the runner its threat.
    expect(chaser.path).toBeUndefined();
    expect(chaser.target).toBeDefined();
    expect(chaser.avoid).toBeUndefined();
    expect(runner.flee).toBeDefined();
    expect(runner.path).toBeUndefined();
    budget.left = 10_000;
    movementSystem(w, 0.05, rules, open, undefined, budget);
    expect(chaser.path?.length).toBeGreaterThan(0);
    expect(runner.flee).toBeUndefined();
    expect(runner.path?.length).toBeGreaterThan(0);
    expect(budget.left).toBeLessThan(10_000);
  });

  it('walks along a path and faces the travel direction', () => {
    const w = createWorld<UnitEntity>();
    const e = w.add({ ...unit(0, 10, 10), path: [{ x: 1, y: 0 }] });
    movementSystem(w, 0.1, rules, open);
    expect(e.position!.x).toBeGreaterThan(10);
    expect(e.unit!.dir).toBe(2);
  });

  it('walks at the speed the rules give it', () => {
    const slow = testUnitRules({ walkSpeed: () => 10 });
    const w = createWorld<UnitEntity>();
    const e = w.add({ ...unit(0, 10, 10), path: [{ x: 5, y: 0 }] });
    movementSystem(w, 0.5, slow, open);
    expect(e.position!.x).toBeCloseTo(15);
  });

  describe('a group pace', () => {
    const slow = testUnitRules({ walkSpeed: () => 10 });

    it('caps the speed, and is dropped on arrival', () => {
      const w = createWorld<UnitEntity>();
      const e = w.add({ ...unit(0, 10, 10), path: [{ x: 5, y: 0 }], pace: 4 });
      movementSystem(w, 0.5, slow, open);
      expect(e.position!.x).toBeCloseTo(12);
      // Slower units than the pace walk at their own speed.
      e.pace = 40;
      movementSystem(w, 0.5, slow, open);
      expect(e.position!.x).toBeCloseTo(17);
      for (let i = 0; i < 40; i++) movementSystem(w, 0.5, slow, open);
      expect(e.path).toEqual([]);
      expect(e.pace).toBeUndefined();
    });

    it('lasts from leg to leg of a route and on patrol', () => {
      const w = createWorld<UnitEntity>();
      const routed = w.add({
        ...unit(0, 10, 10),
        path: [{ x: 1, y: 0 }],
        route: [{ x: 2, y: 0 }],
        pace: 4,
      });
      const patrol = w.add({
        ...unit(0, 10, 110),
        path: [{ x: 1, y: 5 }],
        patrol: [
          { x: 0, y: 5 },
          { x: 1, y: 5 },
        ],
        pace: 4,
      });
      for (let i = 0; i < 12; i++) movementSystem(w, 0.5, slow, open);
      expect(routed.pace).toBe(4);
      expect(patrol.pace).toBe(4);
      for (let i = 0; i < 12; i++) movementSystem(w, 0.5, slow, open);
      expect(routed.route).toBeUndefined();
      expect(routed.pace).toBeUndefined();
      expect(patrol.pace).toBe(4);
    });

    it('is dropped once the unit fights or runs', () => {
      const w = createWorld<UnitEntity>();
      const fighter = w.add({
        ...unit(0, 10, 10),
        path: [{ x: 5, y: 0 }],
        pace: 4,
        target: unit(1, 30, 10),
      });
      const runner = w.add({
        ...unit(0, 10, 200),
        path: [{ x: 5, y: 10 }],
        pace: 4,
        flee: { x: 0, y: 200 },
      });
      movementSystem(w, 0.05, slow, open);
      expect(fighter.pace).toBeUndefined();
      expect(runner.pace).toBeUndefined();
    });
  });

  it('maps vectors to 8 directions clockwise from up', () => {
    expect(directionFor(0, -1, 5)).toBe(0);
    expect(directionFor(1, 1, 0)).toBe(3);
    expect(directionFor(-1, 0, 0)).toBe(6);
    expect(directionFor(0, 0, 5)).toBe(5);
  });

  it('both sides only engage enemies within sight', () => {
    const w = createWorld<UnitEntity>();
    const p = w.add(unit(0, 10, 10));
    const far = w.add(unit(1, 2000, 2000));
    const near = w.add(unit(1, 60, 10));
    targetingSystem(w, rules, SCAN);
    expect(p.target).toBe(near);
    expect(near.target).toBe(p);
    expect(far.target).toBeUndefined();
    const w2 = createWorld<UnitEntity>();
    const lone = w2.add(unit(0, 10, 10));
    w2.add(unit(1, 3000, 10));
    targetingSystem(w2, rules, SCAN);
    expect(lone.target).toBeUndefined();
  });

  it('lets a unit marked adjacentOnly hit only a cell next to it, every frame', () => {
    const adj = testUnitRules({ adjacentOnly: (e) => !!e.selected });
    const w = createWorld<UnitEntity>();
    const p = w.add({ ...unit(0, 10, 10), selected: true });
    w.add(unit(1, 10 + 2 * 20, 10));
    // Frame 5 is not its turn for the periodic scan, and the foe is two
    // cells off, so it ignores it.
    targetingSystem(w, adj, adj.frameSeconds);
    expect(p.target).toBeUndefined();
    const near = w.add(unit(1, 10 + 20, 10));
    targetingSystem(w, adj, adj.frameSeconds);
    expect(p.target).toBe(near);
  });

  it('has an adjacentOnly unit melee its target instead of shooting', () => {
    const adj = testUnitRules({ adjacentOnly: (e) => !!e.selected });
    const w = createWorld<UnitEntity>();
    const shooter = w.add({
      ...unit(0, 10, 10),
      selected: true,
      stats: { ...unit(0, 10, 10).stats!, range: 6, attack: 5 },
    });
    const foe = w.add(unit(1, 10 + 20, 10));
    targetingSystem(w, adj, adj.frameSeconds);
    expect(shooter.target).toBe(foe);
    const events: UnitEvent[] = [];
    combatSystem(w, 0.05, adj, () => 0, events);
    expect(events.map((v) => v.kind)).toContain('melee');
    expect(events.map((v) => v.kind)).not.toContain('fire');
    expect([...w.with('projectile')]).toHaveLength(0);
    expect(foe.health!.hp).toBeLessThan(foe.health!.max);
  });

  it('measures sight in cells along the longer axis', () => {
    // 9 cells across and 9 down is 9 cells away, within a sight of 9.
    const w = createWorld<UnitEntity>();
    const p = w.add(unit(0, 10, 10));
    const diagonal = w.add(unit(1, 10 + 9 * 20, 10 + 9 * 20));
    targetingSystem(w, rules, SCAN);
    expect(p.target).toBe(diagonal);
  });

  it('lets each unit look once every scanFrames frames, taking turns', () => {
    const w = createWorld<UnitEntity>();
    // A 5 x 4 block of units, all within sight of the cell a foe appears in.
    const units = Array.from({ length: 20 }, (_, i) =>
      w.add(unit(0, 10 + (i % 5) * 20, 10 + Math.floor(i / 5) * 20))
    );
    const looked = new Map<UnitEntity, number[]>();
    // A fresh foe each frame shows which units looked on that frame.
    for (let frame = 0; frame < 2 * rules.scanFrames; frame++) {
      const foe = w.add(unit(1, 10 + 6 * 20, 10 + 2 * 20));
      targetingSystem(w, rules, frame === 0 ? 0 : rules.frameSeconds);
      for (const e of units) {
        if (e.target) looked.set(e, [...(looked.get(e) ?? []), frame]);
      }
      for (const e of w.entities) e.target = undefined;
      w.remove(foe);
    }
    for (const [i, e] of units.entries()) {
      const first = i % rules.scanFrames;
      expect(looked.get(e)).toEqual([first, first + rules.scanFrames]);
    }
  });

  it('does not look while walking under orders, running or already fighting', () => {
    const w = createWorld<UnitEntity>();
    const walking = w.add(unit(0, 10, 10));
    walking.forcedMove = true;
    const running = w.add(unit(0, 10, 30));
    running.flee = { x: 0, y: 0 };
    const fighting = w.add(unit(0, 10, 50));
    const other = w.add(unit(1, 2000, 2000));
    fighting.target = other;
    fighting.ordered = true;
    w.add(unit(1, 60, 30));
    targetingSystem(w, rules, SCAN);
    expect(walking.target).toBeUndefined();
    expect(running.target).toBeUndefined();
    expect(fighting.target).toBe(other);
  });

  it('melee hits deal the rules damage, and kills start the death animation', () => {
    const w = createWorld<UnitEntity>();
    const a = w.add(unit(0, 10, 10, { attack: 30 }));
    const b = w.add(unit(1, 20, 10));
    const events: UnitEvent[] = [];
    targetingSystem(w, rules);
    combatSystem(w, 0.016, rules, () => 0, events);
    expect(b.dying).toBeDefined();
    expect(b.unit!.anim).toBe(Anim.Die);
    expect(sideCount(w, 1)).toBe(0);
    expect(a.kills).toBe(1);
    expect(events.map((e) => e.kind)).toEqual(['melee', 'death']);
    expect(events[1].killer).toBe(a);
    let removed = 0;
    for (let i = 0; i < 200; i++) {
      animationSystem(w, 0.016, rules, noFrames, () => removed++);
    }
    expect(removed).toBe(1);
    expect(w.entities).not.toContain(b);
  });

  it('keeps a corpse on its last death frame when corpseSeconds is Infinity', () => {
    const forever = {
      ...rules,
      animation: { ...rules.animation, corpseSeconds: Infinity },
    };
    const w = createWorld<UnitEntity>();
    const b = w.add(unit(1, 20, 10));
    b.dying = forever.animation.dieSeconds;
    b.unit!.anim = Anim.Die;
    let removed = 0;
    for (let i = 0; i < 10_000; i++) {
      animationSystem(
        w,
        0.1,
        forever,
        () => 4,
        () => removed++
      );
    }
    expect(removed).toBe(0);
    expect(w.entities).toContain(b);
    expect(b.unit!.frame).toBe(3);
    expect(sideCount(w, 1)).toBe(0);
  });

  it('ranged units fire projectiles that land after flight time', () => {
    const w = createWorld<UnitEntity>();
    w.add(unit(0, 10, 10, { range: 8, accuracy: 100 }));
    const b = w.add(unit(1, 110, 10));
    targetingSystem(w, rules);
    combatSystem(w, 0.016, rules, () => 0);
    expect([...w.with('projectile')]).toHaveLength(1);
    expect(b.health!.hp).toBe(20);
    for (let i = 0; i < 30; i++) combatSystem(w, 0.016, rules, () => 0.99);
    expect(b.health!.hp).toBeLessThan(20);
    expect([...w.with('projectile')]).toHaveLength(0);
  });

  it('misses when the roll is above the hit chance', () => {
    const w = createWorld<UnitEntity>();
    w.add(unit(0, 10, 10, { accuracy: 50 }));
    const b = w.add(unit(1, 20, 10));
    targetingSystem(w, rules);
    combatSystem(w, 0.016, rules, () => 0.6);
    expect(b.health!.hp).toBe(20);
  });

  it('halves a low shooter’s hit chance across a wall', () => {
    const walled = testUnitRules({
      terrain: { elevated: () => false, wall: (x) => x === 3 },
    });
    const w = createWorld<UnitEntity>();
    const shooter = w.add(unit(0, 10, 10, { range: 8, accuracy: 80 }));
    const b = w.add(unit(1, 110, 10));
    shooter.target = b;
    const targets = () =>
      [...w.with('projectile')].map((p) => p.projectile.target);
    combatSystem(w, 0.016, walled, () => 0.5); // 50 >= 80 * 0.5: a miss
    expect(targets()).toEqual([undefined]);
    shooter.cooldown = 0;
    combatSystem(w, 0.016, rules, () => 0.5); // no wall: a hit
    expect(targets()).toHaveLength(2);
    expect(targets()).toContain(b);
  });

  describe('a shot the terrain stops', () => {
    // Cell (3, 0) stops shots; the shooter stands at (0, 0), its target at (5, 0).
    const stopped = testUnitRules({
      terrain: {
        elevated: () => false,
        wall: () => false,
        stopsShot: (x, y) => x === 3 && y === 0,
      },
    });
    const setup = (hold = false) => {
      const w = createWorld<UnitEntity>();
      const shooter = w.add(unit(0, 10, 10, { range: 8 }));
      shooter.hold = hold;
      const target = w.add(unit(1, 110, 10));
      shooter.target = target;
      return { w, shooter, target };
    };

    it('is not fired', () => {
      const { w, target } = setup();
      combatSystem(w, 0.016, stopped, () => 0);
      expect([...w.with('projectile')]).toHaveLength(0);
      expect(target.health!.hp).toBe(20);
      combatSystem(w, 0.016, rules, () => 0);
      expect([...w.with('projectile')]).toHaveLength(1);
    });

    it('sends a reloaded shooter, even one holding its post, walking to its target', () => {
      for (const hold of [false, true]) {
        const { w, shooter } = setup(hold);
        movementSystem(w, 0.05, stopped, open);
        expect(shooter.unit!.moving).toBe(true);
        // Up to the cell next to the target, whose own cell is taken.
        expect(shooter.path?.at(-1)).toEqual({ x: 4, y: 0 });
      }
    });

    it('keeps a shooter that is still reloading where it stands', () => {
      const { w, shooter } = setup();
      shooter.cooldown = 1;
      movementSystem(w, 0.05, stopped, open);
      expect(shooter.unit!.moving).toBe(false);
      expect(shooter.path).toBeUndefined();
    });

    it('lets a shooter with a clear line stand and shoot', () => {
      const { w, shooter } = setup();
      movementSystem(w, 0.05, rules, open);
      expect(shooter.unit!.moving).toBe(false);
    });
  });

  it('flies every shot for the same time, whatever the distance', () => {
    const w = createWorld<UnitEntity>();
    const near = w.add(unit(0, 10, 10, { range: 20 }));
    const far = w.add(unit(0, 10, 50, { range: 20 }));
    near.target = w.add(unit(1, 50, 10));
    far.target = w.add(unit(1, 350, 50));
    combatSystem(w, 0.016, rules, () => 0);
    const shots = [...w.with('projectile')].map((p) => p.projectile);
    expect(shots.map((p) => p.duration)).toEqual([0.4, 0.4]);
  });

  it('gives a shot the shooter’s facing and the kind its rules pick', () => {
    const w = createWorld<UnitEntity>();
    const xbow = w.add(unit(0, 10, 10, { range: 8 }));
    xbow.unit!.type = 1;
    xbow.unit!.dir = 3;
    xbow.target = w.add(unit(1, 110, 10));
    const events: UnitEvent[] = [];
    combatSystem(w, 0.016, rules, () => 0, events);
    const [p] = [...w.with('projectile')].map((e) => e.projectile);
    expect(p.kind).toBe('bolt');
    expect(p.dir).toBe(3);
    expect(events).toMatchObject([{ kind: 'fire', dir: 3, shot: 'bolt' }]);
  });

  it('flies a miss to near the target and lands it without harm', () => {
    const w = createWorld<UnitEntity>();
    const shooter = w.add(unit(0, 10, 10, { range: 8, accuracy: 50 }));
    const b = w.add(unit(1, 110, 110));
    shooter.target = b;
    const rolls = [0.9, 0.99, 0]; // miss, then +1 cell on x, -1 cell on y
    const events: UnitEvent[] = [];
    combatSystem(w, 0.016, rules, () => rolls.shift() ?? 0.99, events);
    const [p] = [...w.with('projectile')].map((e) => e.projectile);
    expect(p.to).toEqual({ x: 130, y: 90 });
    expect(p.target).toBeUndefined();
    expect(p.damage).toBe(0);
    shooter.target = undefined;
    for (let i = 0; i < 30; i++) combatSystem(w, 0.016, rules, () => 0, events);
    expect([...w.with('projectile')]).toHaveLength(0);
    expect(b.health!.hp).toBe(20);
    expect(events.map((e) => e.kind)).toEqual(['fire', 'land']);
    expect(events[1]).toMatchObject({ x: 130, y: 90 });
  });

  it('lands a hit on a target that died in flight without harm', () => {
    const w = createWorld<UnitEntity>();
    const shooter = w.add(unit(0, 10, 10, { range: 8 }));
    const b = w.add(unit(1, 110, 10));
    shooter.target = b;
    combatSystem(w, 0.016, rules, () => 0);
    shooter.target = undefined;
    b.health!.hp = 0;
    const events: UnitEvent[] = [];
    for (let i = 0; i < 30; i++) combatSystem(w, 0.016, rules, () => 0, events);
    expect(events.map((e) => e.kind)).toEqual(['land']);
    expect(b.health!.hp).toBe(0);
  });

  it('scatters a miss by whole cells and keeps it on the map', () => {
    const max = 256 * 20 - 10;
    expect(missLanding({ x: 110, y: 110 }, rules, () => 0.5)).toEqual({
      x: 110,
      y: 110,
    });
    expect(missLanding({ x: 10, y: max }, rules, () => 0)).toEqual({
      x: 10,
      y: max - 20,
    });
    expect(missLanding({ x: 10, y: max }, rules, () => 0.99)).toEqual({
      x: 30,
      y: max,
    });
  });

  it('plays the attack animation once and the walk cycle while moving', () => {
    const w = createWorld<UnitEntity>();
    const e = w.add(unit(0, 10, 10));
    const frames = (_: number, anim: Anim) => (anim === Anim.Attack ? 3 : 8);
    e.unit!.anim = Anim.Attack;
    animationSystem(w, 0.1, rules, frames, () => undefined);
    expect(e.unit!.frame).toBe(1);
    animationSystem(w, 0.2, rules, frames, () => undefined);
    expect(e.unit!.anim).toBe(Anim.Walk);
    e.unit!.moving = true;
    animationSystem(w, 0.25, rules, frames, () => undefined);
    expect(e.unit!.frame).toBe(2);
  });

  describe('an attack its type holds', () => {
    const holding = testUnitRules({
      animation: {
        ...rules.animation,
        attackOf: (type) => (type === 5 ? { fps: 4, hold: true } : undefined),
      },
    });
    const frames = (_: number, anim: Anim) => (anim === Anim.Attack ? 3 : 8);
    const setup = () => {
      const w = createWorld<UnitEntity>();
      const e = w.add(unit(0, 10, 10));
      e.unit!.type = 5;
      e.unit!.anim = Anim.Attack;
      e.strike = { cell: { x: 2, y: 0 } };
      const step = (dt: number) =>
        animationSystem(w, dt, holding, frames, () => undefined);
      return { w, e, step };
    };

    it('plays at its own rate and stays on its last frame while the unit keeps attacking', () => {
      const { e, step } = setup();
      step(0.25);
      expect(e.unit!.frame).toBe(1);
      step(0.25);
      expect(e.unit!.frame).toBe(2);
      step(5);
      expect(e.unit).toMatchObject({ anim: Anim.Attack, frame: 2 });
    });

    it('holds for a living target as for a structure', () => {
      const { w, e, step } = setup();
      e.strike = undefined;
      e.target = w.add(unit(1, 50, 10));
      step(5);
      expect(e.unit).toMatchObject({ anim: Anim.Attack, frame: 2 });
      e.target.health!.hp = 0;
      step(0.1);
      expect(e.unit).toMatchObject({ anim: Anim.Walk, frame: 0 });
    });

    it('stops at once, also halfway, when the order is gone or the unit walks', () => {
      const { e, step } = setup();
      step(0.25);
      e.strike = undefined;
      step(0.1);
      expect(e.unit).toMatchObject({ anim: Anim.Walk, frame: 0, animTime: 0 });

      e.unit!.anim = Anim.Attack;
      e.strike = { cell: { x: 2, y: 0 } };
      step(5);
      e.unit!.moving = true;
      step(0.25);
      expect(e.unit).toMatchObject({ anim: Anim.Walk, frame: 2 });
    });

    it('leaves the other types to the default attack', () => {
      const { e, step } = setup();
      e.unit!.type = 0;
      step(1 / rules.animation.attackFps);
      expect(e.unit!.frame).toBe(1);
      step(5);
      expect(e.unit!.anim).toBe(Anim.Walk);
    });
  });
});
