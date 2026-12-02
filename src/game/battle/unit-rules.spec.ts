import { describe, expect, it } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import { Anim, type UnitEntity } from '~/engine/units/entity';
import { reach, wallBetween } from '~/engine/units/rules';
import { combatSystem } from '~/engine/units/systems';
import { testUnit } from '~/test/unit-fixtures';

import { CELL_ELEVATED, CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { earnsVeteran, VETERAN_KILLS } from './veterans';
import {
  damage,
  draculaUnitRules,
  footprint,
  TOWER_REACH_BONUS,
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
  },
  health: { hp: 10, max: 10 },
});

describe('towers and walls (FUN_00456df0 / FUN_0045a520)', () => {
  it('gives a shooter standing in a building 4 more cells of reach, not a swordsman', () => {
    const rules = draculaUnitRules({
      elevated: (x) => x === 5,
      wall: () => false,
    });
    expect(reach(shooter(5, 5, 8), rules)).toBe(
      (8 + TOWER_REACH_BONUS) * CELL_PX
    );
    expect(reach(shooter(6, 5, 8), rules)).toBe(8 * CELL_PX);
    expect(reach(shooter(5, 5, 0), rules)).toBe(reach(shooter(6, 5, 0), rules));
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

describe('Dracula movement', () => {
  it('walks badly hurt units at half speed', () => {
    const healthy = testUnit(0, 0, 0, { speed: 4 });
    const hurt = testUnit(0, 0, 0, { speed: 4 });
    hurt.health!.hp = 6;
    expect(walkSpeed(healthy)).toBe(32);
    expect(walkSpeed(hurt)).toBe(16);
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
