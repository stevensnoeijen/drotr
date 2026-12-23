import { describe, expect, it } from 'vitest';

import { createCellGrid } from '~/engine/grid/cell-grid';
import { createWorld } from '~/engine/ecs/world';
import type { Passable, Point } from '~/engine/grid/pathfinding';
import { movementSystem } from '~/engine/units/systems';
import { testUnit } from '~/test/unit-fixtures';

import { CELL_GRID, CELL_PX, TILE_GRID, type CountyMap } from '../formats/map';
import type { BattleEntity } from './entity';
import { orderUnits } from './orders';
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
    }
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
