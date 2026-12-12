import { describe, expect, it } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import { Anim, type UnitEntity } from '~/engine/units/entity';
import { reach, wallBetween } from '~/engine/units/rules';
import { combatSystem } from '~/engine/units/systems';
import { testUnit } from '~/test/unit-fixtures';

import type { GameData } from '../data/gamedata';
import { CELL_ELEVATED, CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { earnsVeteran, VETERAN_KILLS } from './veterans';
import {
  anyCanAttack,
  canAttack,
  damage,
  detectCells,
  draculaUnitRules,
  footprint,
  misfires,
  TOWER_REACH_BONUS,
  TOWER_SIGHT_BONUS,
  unitStats,
  walkSpeed,
} from './unit-rules';

const shooter = (cx: number, cy: number, range: number): UnitEntity => ({
  position: { x: cx * CELL_PX + 10, y: cy * CELL_PX + 10 },
  unit: {
    type: 1,
    side: 0,
    dir: 0,
    frame: 0,
    anim: Anim.Walk,
    animTime: 0,
    moving: false,
  },
  stats: {
    hp: 10,
    attack: 3,
    accuracy: 80,
    defence: 1,
    range,
    speed: 2,
    reload: 2,
    sight: 4,
  },
  health: { hp: 10, max: 10 },
});

describe('towers and walls (FUN_0045a520)', () => {
  const rules = draculaUnitRules({
    elevated: (x) => x === 5,
    wall: () => false,
  });
  const below = shooter(20, 5, 0);

  it('lets a crossbowman in a building shoot 4 cells further at a target below', () => {
    expect(reach(shooter(5, 5, 8), rules, below)).toBe(
      (8 + TOWER_REACH_BONUS) * CELL_PX
    );
    expect(reach(shooter(6, 5, 8), rules, below)).toBe(8 * CELL_PX);
  });

  it('gives no bonus against a target in a building too', () => {
    expect(reach(shooter(5, 5, 8), rules, shooter(5, 15, 0))).toBe(8 * CELL_PX);
  });

  it('gives no bonus to artillery or melee units', () => {
    const catapult = shooter(5, 5, 10);
    catapult.unit!.type = 6;
    expect(reach(catapult, rules, below)).toBe(10 * CELL_PX);
    expect(reach(shooter(5, 5, 0), rules, below)).toBe(
      reach(shooter(6, 5, 0), rules, below)
    );
  });

  it('finds a wall on the line of fire', () => {
    const rules = draculaUnitRules({
      elevated: () => false,
      wall: (x, y) => x === 10 && y === 10,
    });
    expect(
      wallBetween(
        { x: 5 * CELL_PX, y: 5 * CELL_PX },
        { x: 15 * CELL_PX, y: 15 * CELL_PX },
        rules
      )
    ).toBe(true);
    expect(
      wallBetween(
        { x: 5 * CELL_PX, y: 6 * CELL_PX },
        { x: 15 * CELL_PX, y: 6 * CELL_PX },
        rules
      )
    ).toBe(false);
  });

  it('uses the elevated cell flag of the building map', () => {
    expect(CELL_ELEVATED).toBe(0x100000);
  });
});

describe('target detection (FUN_00456df0)', () => {
  const tower = { elevated: (x: number) => x === 5, wall: () => false };
  const at = (side: 0 | 1, cx: number, type = 0, sight = 3) => {
    const e = testUnit(side, cx * CELL_PX + 10, 5 * CELL_PX + 10, { sight });
    e.unit!.type = type;
    return e;
  };

  it('spots enemies 2 * sight + 2 cells off for the player, + 4 for the enemy', () => {
    expect(detectCells(at(0, 1), tower)).toBe(8);
    expect(detectCells(at(1, 1), tower)).toBe(10);
  });

  it('adds 4 cells for any unit standing in a building', () => {
    expect(TOWER_SIGHT_BONUS).toBe(4);
    expect(detectCells(at(0, 5), tower)).toBe(8 + 4);
    expect(detectCells(at(1, 5, 1, 4), tower)).toBe(12 + 4);
  });

  it('never lets a juggernaut pick a target itself', () => {
    expect(detectCells(at(0, 1, 5), tower)).toBe(0);
    expect(detectCells(at(1, 5, 5), tower)).toBe(0);
  });

  it('takes sight from the unit table at 0x492560', () => {
    const column = (v: number) => Array.from({ length: 9 }, () => [v, v]);
    const tables = {
      hp: column(10),
      attack: column(1),
      accuracy: column(50),
      defence: column(1),
      range: column(0),
      speed: column(3),
      statB: [[2, 2], [4, 5], ...column(3).slice(2)],
    } as unknown as GameData['units'];
    expect(unitStats(tables, 0, false).sight).toBe(2);
    expect(unitStats(tables, 1, false).sight).toBe(4);
    expect(unitStats(tables, 1, false, true).sight).toBe(5);
  });

  it('takes defence and speed from their tables as they are, knights too', () => {
    const column = (v: number) => Array.from({ length: 9 }, () => [v, v]);
    const tables = {
      hp: column(10),
      attack: column(1),
      accuracy: column(50),
      defence: column(7),
      range: column(0),
      speed: column(4),
      statB: column(3),
    } as unknown as GameData['units'];
    expect(unitStats(tables, 3, false)).toMatchObject({ defence: 7, speed: 4 });
  });
});

describe('juggernaut targets', () => {
  const of = (side: 0 | 1, type: number, x = 10) => {
    const e = testUnit(side, x, 10);
    e.unit!.type = type;
    return e;
  };

  it('are siege equipment only; other units attack anything', () => {
    const types = [0, 1, 3, 5, 6, 7];
    const targets = (type: number) =>
      types.filter((t) => canAttack(of(0, type), of(1, t)));
    expect(targets(5)).toEqual([5, 6, 7]);
    for (const type of [0, 1, 3, 6, 7]) expect(targets(type)).toEqual(types);
  });

  it('let a mixed selection attack soldiers, but not juggernauts alone', () => {
    const soldier = of(1, 0);
    expect(anyCanAttack([of(0, 5), of(0, 5)], soldier)).toBe(false);
    expect(anyCanAttack([of(0, 5), of(0, 0)], soldier)).toBe(true);
    expect(anyCanAttack([of(0, 5)], of(1, 6))).toBe(true);
  });

  it('do not include a soldier hitting it, but do include another juggernaut', () => {
    for (const [type, fights] of [
      [0, false],
      [5, true],
    ] as const) {
      const w = createWorld<UnitEntity>();
      const ram = w.add(of(0, 5));
      const foe = w.add(of(1, type, 30));
      foe.target = ram;
      combatSystem(w, 0.016, draculaUnitRules(), () => 0);
      expect(ram.health!.hp).toBeLessThan(ram.health!.max);
      expect(ram.target).toBe(fights ? foe : undefined);
    }
  });
});

describe('Dracula damage', () => {
  it('deals attack x1.5 + 1 minus half the defence, at least 1', () => {
    const a = testUnit(0, 0, 0, { attack: 30 });
    const b = testUnit(1, 0, 0, { defence: 2 });
    expect(damage(a, b)).toBe(45);
    expect(
      damage(
        testUnit(0, 0, 0, { attack: 0 }),
        testUnit(1, 0, 0, { defence: 50 })
      )
    ).toBe(1);
  });

  it('makes berserkers deal more damage and take more', () => {
    const n = testUnit(0, 0, 0);
    const b = testUnit(0, 0, 0, {}, { mind: 'berserk' });
    const foe = testUnit(1, 0, 0);
    expect(damage(b, foe)).toBeGreaterThan(damage(n, foe));
    expect(damage(foe, b)).toBeGreaterThan(damage(foe, n));
  });

  it('is what the engine combat deals with these rules', () => {
    const rules = draculaUnitRules();
    const w = createWorld<UnitEntity>();
    const a = w.add(testUnit(0, 10, 10, { attack: 4 }));
    const b = w.add(testUnit(1, 20, 10, { defence: 2, hp: 50 }));
    a.target = b;
    combatSystem(w, 0.016, rules, () => 0);
    expect(b.health!.hp).toBe(50 - damage(a, b));
  });
});

describe('cannons', () => {
  it('blow themselves up once in a thousand shots, and nothing else does', () => {
    const of = (type: number) => {
      const u = testUnit(0, 0, 0);
      u.unit!.type = type;
      return u;
    };
    expect(misfires(of(7), () => 0.0009)).toBe(true);
    expect(misfires(of(7), () => 0.001)).toBe(false);
    expect(misfires(of(6), () => 0)).toBe(false);
  });
});

describe('Dracula movement', () => {
  const walker = (type: number, speed: number, hp = 20) => {
    const e = testUnit(0, 0, 0, { speed, hp: 20 });
    e.unit!.type = type;
    e.health!.hp = hp;
    return e;
  };

  it('walks speed pixels a frame: 20 px/s a point (FUN_004580e0)', () => {
    expect(walkSpeed(walker(0, 2))).toBe(40); // swordsman, crossbowman, juggernaut
    expect(walkSpeed(walker(3, 4))).toBe(80); // knight
    expect(walkSpeed(walker(6, 1))).toBe(20); // catapult, cannon
  });

  it('walks a point slower below 25% health, at least 1', () => {
    expect(walkSpeed(walker(0, 2, 5))).toBe(40); // exactly 25%
    expect(walkSpeed(walker(0, 2, 4))).toBe(20);
    expect(walkSpeed(walker(3, 4, 4))).toBe(60);
    expect(walkSpeed(walker(5, 1, 4))).toBe(20);
  });

  it('never slows catapults and cannons', () => {
    expect(walkSpeed(walker(6, 2, 1))).toBe(40);
    expect(walkSpeed(walker(7, 2, 1))).toBe(40);
  });

  it('gives knights and siege engines a 2x2 footprint', () => {
    expect([0, 1, 3, 5, 6, 7].map(footprint)).toEqual([1, 1, 2, 2, 2, 2]);
  });
});

describe('veterans', () => {
  it('are made by enough kills, once', () => {
    const e: BattleEntity = testUnit(0, 0, 0);
    e.kills = VETERAN_KILLS - 1;
    expect(earnsVeteran(e)).toBe(false);
    e.kills = VETERAN_KILLS;
    expect(earnsVeteran(e)).toBe(true);
    e.veteran = true;
    expect(earnsVeteran(e)).toBe(false);
  });
});
