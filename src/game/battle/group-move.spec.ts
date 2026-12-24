import { describe, expect, it } from 'vitest';

import { createCellGrid } from '~/engine/grid/cell-grid';
import { createWorld } from '~/engine/ecs/world';
import type { Passable, Point } from '~/engine/grid/pathfinding';
import { movementSystem } from '~/engine/units/systems';
import { testUnit } from '~/test/unit-fixtures';

import { CELL_GRID, CELL_PX, TILE_GRID, type CountyMap } from '../formats/map';
import type { BattleEntity } from './entity';
import { applyCommand, orderUnits, queueOrder, startRoute } from './orders';
import { draculaUnitRules, footprint, FRAME_SECONDS } from './unit-rules';

const map = (): CountyMap => ({
  ...createCellGrid(CELL_GRID),
  tiles: new Uint32Array(TILE_GRID * TILE_GRID),
});
const px = (c: number) => c * CELL_PX + CELL_PX / 2;
/** Speeds of the EXE's swordsman, knight and catapult. */
const SPEED: Record<number, number> = { 0: 2, 3: 4, 6: 1 };
const unitAt = (type: number, cx: number, cy: number): BattleEntity => {
  const u: BattleEntity = {
    ...testUnit(0, px(cx), px(cy), { speed: SPEED[type] }),
    kind: type as BattleEntity['kind'],
  };
  u.unit!.type = type;
  return u;
};
const cellUnder = (u: BattleEntity): Point => ({
  x: Math.floor(u.position!.x / CELL_PX),
  y: Math.floor(u.position!.y / CELL_PX),
});

/**
 * A courtyard with walls on x 30 and 44 and y 30 and 44, so open cells x
 * 31..43, y 31..43, and a gate three cells wide at (36..38, 44).
 */
const yard: Passable = (x, y) => {
  const wall =
    ((x === 30 || x === 44) && y >= 30 && y <= 44) ||
    ((y === 30 || y === 44) && x >= 30 && x <= 44);
  return !wall || (y === 44 && x >= 36 && x <= 38);
};
const insideYard = (u: BattleEntity) => {
  const c = cellUnder(u);
  const n = footprint(u.unit!.type);
  return c.x >= 31 && c.y >= 31 && c.x + n - 1 <= 43 && c.y + n - 1 <= 43;
};
const ground = (units?: BattleEntity[]) => ({
  map: map(),
  passable: yard,
  units,
});

/** Swordsmen, knights and catapults below the courtyard, beside its gate. */
const mixedArmy = (n = 1) => [
  ...Array.from({ length: 8 * n }, (_, i) =>
    unitAt(0, 20 + (i % 16), 52 + Math.floor(i / 16))
  ),
  ...Array.from({ length: 3 * n }, (_, i) =>
    unitAt(3, 20 + 3 * (i % 6), 55 + 2 * Math.floor(i / 6))
  ),
  ...Array.from({ length: n }, (_, i) => unitAt(6, 40 + 3 * i, 55)),
];

const walk = (units: BattleEntity[], seconds: number) => {
  const w = createWorld<BattleEntity>();
  for (const u of units) w.add(u);
  const rules = draculaUnitRules();
  for (let t = 0; t < seconds; t += FRAME_SECONDS) {
    movementSystem(w, FRAME_SECONDS, rules, yard);
  }
};

describe('a group sent into a courtyard', () => {
  it('gets places inside it, behind its wall as the crow flies nowhere', () => {
    const army = mixedArmy();
    // The click is next to the left wall: as the crow flies, cells outside
    // that wall are nearer to it than the far side of the courtyard.
    orderUnits(army, { x: px(32), y: px(37) }, undefined, null, ground(army));
    for (const u of army) {
      const end = u.path!.at(-1)!;
      const n = footprint(u.unit!.type);
      expect(end.x).toBeGreaterThanOrEqual(31);
      expect(end.x + n - 1).toBeLessThanOrEqual(43);
      expect(end.y + n - 1).toBeLessThanOrEqual(43);
    }
  });

  it.each([1, 2])(
    'walks in and ends up inside it, knights and catapults too (%i x the army)',
    (n) => {
      const army = mixedArmy(n);
      orderUnits(army, { x: px(37), y: px(37) }, undefined, null, ground(army));
      walk(army, 90);
      expect(army.filter((u) => !insideYard(u)).map(cellUnder)).toEqual([]);
      if (n === 1) expect(army.every((u) => !u.path?.length)).toBe(true);
    },
    // Ninety seconds of a battle, step by step.
    20_000
  );

  it('keeps clear of units outside the order that stand there', () => {
    const idle = unitAt(0, 37, 37);
    const u = unitAt(0, 37, 50);
    orderUnits(
      [u],
      { x: px(37), y: px(37) },
      undefined,
      null,
      ground([idle, u])
    );
    const end = u.path!.at(-1)!;
    expect(end).not.toEqual({ x: 37, y: 37 });
    expect(Math.max(Math.abs(end.x - 37), Math.abs(end.y - 37))).toBe(1);
  });
});

describe('formation walking into a courtyard', () => {
  it('gives a follower whose place is behind the wall the nearest place inside', () => {
    // The follower is 10 cells right of the leader: its copied place,
    // (47, 33), is outside the right wall.
    const leader = unitAt(0, 37, 50);
    const follower = unitAt(0, 47, 50);
    const near = unitAt(0, 39, 50);
    orderUnits(
      [leader, follower, near],
      { x: px(37), y: px(33) },
      undefined,
      null,
      ground(),
      true
    );
    expect(leader.path!.at(-1)).toEqual({ x: 37, y: 33 });
    expect(follower.path!.at(-1)).toEqual({ x: 43, y: 33 });
    // A follower whose place is inside keeps the leader's path, shifted.
    expect(near.path).toEqual(
      leader.path!.map((c) => ({ x: c.x + 2, y: c.y }))
    );
  });
});

describe('formation walking with knights', () => {
  it('gives a knight whose copied place is a hole inside the crowd a place it can walk to', () => {
    // A knight ringed by swordsmen, below the gate: copied into the
    // courtyard, its place would be shut in by theirs.
    const leader = unitAt(0, 37, 50);
    const knight = unitAt(3, 40, 50);
    const ring: BattleEntity[] = [];
    for (let x = 39; x <= 42; x++) {
      for (let y = 49; y <= 52; y++) {
        if (x >= 40 && x <= 41 && y >= 50 && y <= 51) continue;
        ring.push(unitAt(0, x, y));
      }
    }
    const group = [leader, knight, ...ring];
    orderUnits(
      group,
      { x: px(37), y: px(36) },
      undefined,
      null,
      ground(group),
      true
    );
    // The swordsmen keep the shape: each place is the leader's end shifted.
    for (const u of ring) {
      const c = cellUnder(u);
      expect(u.path!.at(-1)).toEqual({ x: c.x, y: c.y - 14 });
    }
    const place = knight.path!.at(-1)!;
    expect(place).not.toEqual({ x: 40, y: 36 });
    // With everyone else in place, a 2x2 unit can walk from the gate to it.
    const others = new Set(
      [leader, ...ring].map((u) => `${u.path!.at(-1)!.x},${u.path!.at(-1)!.y}`)
    );
    const open = (x: number, y: number) =>
      [0, 1].every((dx) =>
        [0, 1].every(
          (dy) => yard(x + dx, y + dy) && !others.has(`${x + dx},${y + dy}`)
        )
      );
    const seen = new Set(['37,44']);
    const todo = [{ x: 37, y: 44 }];
    while (todo.length) {
      const c = todo.pop()!;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const n = { x: c.x + dx, y: c.y + dy };
        const k = `${n.x},${n.y}`;
        if (seen.has(k) || !open(n.x, n.y)) continue;
        if (n.y < 30 || n.y > 50 || n.x < 25 || n.x > 50) continue;
        seen.add(k);
        todo.push(n);
      }
    }
    expect(seen.has(`${place.x},${place.y}`)).toBe(true);
    walk(group, 60);
    expect(group.every(insideYard)).toBe(true);
  });
});

describe('formation walking through a gatehouse', () => {
  it.each([
    ['a swordsman', 0],
    ['a knight', 3],
  ])(
    'gives no knight a place in the passage that would shut the others out, led by %s',
    (_, leaderType) => {
      // A passage three cells wide leads up to the gate; knights in a column
      // behind their leader would get places in it, copied.
      const gatehouse: Passable = (x, y) =>
        yard(x, y) && !((x === 35 || x === 39) && y >= 45 && y <= 50);
      const column = [60, 62, 64, 66, 68].map((y, i) =>
        unitAt(i ? 3 : leaderType, 37, y)
      );
      orderUnits(
        column,
        { x: px(37), y: px(40) },
        undefined,
        null,
        { map: map(), passable: gatehouse, units: column },
        true
      );
      const places = column.map((u) => u.path!.at(-1)!);
      const cellsOf = (c: Point, n = 2) =>
        Array.from(
          { length: n * n },
          (_, i) => `${c.x + (i % n)},${c.y + Math.floor(i / n)}`
        );
      // Each knight can walk to its place from below the passage with all the
      // others in theirs.
      for (const [i, place] of places.entries()) {
        if (!i && !leaderType) continue;
        const taken = new Set(
          places.flatMap((p, j) =>
            j === i ? [] : cellsOf(p, footprint(column[j].unit!.type))
          )
        );
        const open = (x: number, y: number) =>
          [0, 1].every((dx) =>
            [0, 1].every((dy) => gatehouse(x + dx, y + dy))
          ) && !cellsOf({ x, y }).some((k) => taken.has(k));
        const seen = new Set(['37,56']);
        const todo = [{ x: 37, y: 56 }];
        while (todo.length) {
          const c = todo.pop()!;
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const n = { x: c.x + dx, y: c.y + dy };
            const k = `${n.x},${n.y}`;
            if (seen.has(k) || !open(n.x, n.y)) continue;
            if (n.y < 30 || n.y > 60 || n.x < 25 || n.x > 50) continue;
            seen.add(k);
            todo.push(n);
          }
        }
        expect(seen.has(`${place.x},${place.y}`)).toBe(true);
      }
    }
  );
});

describe('the gateway', () => {
  const gateway = [36, 37, 38].map((x) => ({ x, y: 44 }));
  const onGateway = (u: BattleEntity) => {
    const end = u.path!.at(-1)!;
    const n = footprint(u.unit!.type);
    return gateway.some(
      (c) => c.x >= end.x && c.x < end.x + n && c.y >= end.y && c.y < end.y + n
    );
  };

  it.each([false, true])(
    'is walked through to places inside, formation walk %s',
    (formation) => {
      const army = mixedArmy();
      orderUnits(
        army,
        { x: px(37), y: px(37) },
        undefined,
        null,
        { ...ground(army), keepClear: gateway },
        formation
      );
      const outside = army.filter((u) => {
        const end = u.path!.at(-1)!;
        return end.y + footprint(u.unit!.type) - 1 > 43;
      });
      expect(outside).toEqual([]);
    }
  );

  it('bounds the leader’s space in formation walk: no follower gets a place beyond it', () => {
    // Copied, the followers' places would be just outside the gate, a
    // nearly straight walk from where the leader ends.
    const group = [
      unitAt(0, 37, 50),
      unitAt(0, 37, 56),
      unitAt(0, 36, 57),
      unitAt(3, 37, 58),
      unitAt(6, 36, 61),
    ];
    orderUnits(
      group,
      { x: px(37), y: px(40) },
      undefined,
      null,
      { ...ground(group), keepClear: gateway },
      true
    );
    const outside = group.filter((u) => {
      const end = u.path!.at(-1)!;
      return end.y + footprint(u.unit!.type) - 1 > 43;
    });
    expect(outside).toEqual([]);
  });

  it.each([false, true])(
    'gets no places, the yard too full for the group, formation walk %s',
    (formation) => {
      const army = mixedArmy(3);
      orderUnits(
        army,
        { x: px(37), y: px(40) },
        undefined,
        null,
        { ...ground(army), keepClear: gateway },
        formation
      );
      expect(army.filter((u) => u.path?.length && onGateway(u))).toEqual([]);
    }
  );
});

describe('group pace', () => {
  const units = () => [unitAt(3, 10, 10), unitAt(0, 10, 13), unitAt(6, 10, 16)];

  it.each([false, true])(
    'keeps every unit of a move order to the slowest one’s pace, formation walk %s',
    (formation) => {
      const army = units();
      orderUnits(
        army,
        { x: px(60), y: px(13) },
        undefined,
        null,
        ground(),
        formation
      );
      // The catapult's speed of 1 px a frame.
      for (const u of army) expect(u.pace).toBeCloseTo(1 / FRAME_SECONDS);
    }
  );

  it('keeps the knight beside the catapult on the way', () => {
    const [knight, , catapult] = units();
    orderUnits(
      [knight, catapult],
      { x: px(80), y: px(13) },
      undefined,
      null,
      ground()
    );
    walk([knight, catapult], 10);
    // At its own speed the knight would be 150 cells on; on the catapult's
    // pace it is about as far as the catapult, 10 cells.
    const on = (u: BattleEntity) => cellUnder(u).x - 10;
    expect(on(catapult)).toBeGreaterThanOrEqual(8);
    expect(on(knight)).toBeLessThanOrEqual(on(catapult) + 2);
  });

  it('sets no pace for one unit, an attack or a stop, and keeps it on a route', () => {
    const [knight, sword] = units();
    orderUnits([knight], { x: px(60), y: px(10) }, undefined, null, ground());
    expect(knight.pace).toBeUndefined();
    startRoute(
      [knight, sword],
      [
        { x: 60, y: 10 },
        { x: 60, y: 30 },
      ],
      ground()
    );
    expect(knight.pace).toBeCloseTo(2 / FRAME_SECONDS);
    applyCommand('stop', [knight], () => {});
    expect(knight.pace).toBeUndefined();
    const foe = {
      ...unitAt(0, 50, 10),
      unit: { ...sword.unit!, side: 1 as const },
    };
    orderUnits([sword], foe.position!, foe, null, ground());
    expect(sword.pace).toBeUndefined();
  });

  it('keeps it on queued moves, and drops it for a queued attack', () => {
    const [knight, , catapult] = units();
    const both = [knight, catapult];
    orderUnits(both, { x: px(16), y: px(13) }, undefined, null, ground());
    queueOrder(both, { x: px(30), y: px(13) }, undefined, ground());
    expect(knight.route).toHaveLength(1);
    // On the queued leg the knight still walks at the catapult's pace.
    walk(both, 12);
    expect(knight.route?.length).toBeFalsy();
    expect(knight.path?.length).toBeTruthy();
    expect(knight.pace).toBeCloseTo(1 / FRAME_SECONDS);
    const foe = {
      ...unitAt(0, 50, 30),
      unit: { ...knight.unit!, type: 0, side: 1 as const },
    };
    queueOrder([knight], foe.position!, foe, ground());
    walk([knight, catapult, foe], 30);
    expect(knight.target ?? foe.dying !== undefined).toBeTruthy();
    expect(knight.pace).toBeUndefined();
  });
});
