import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import { Anim, type UnitEntity } from '~/engine/units/entity';
import { OPEN_TERRAIN, reach, wallBetween } from '~/engine/units/rules';
import {
  combatSystem,
  targetingSystem,
  type UnitEvent,
} from '~/engine/units/systems';
import { testUnit } from '~/test/unit-fixtures';

import type { GameData } from '../data/gamedata';
import { CELL_ELEVATED, CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { isVeteran, VETERAN_BLOWS } from './veterans';
import {
  adjacentOnly,
  anyCanAttack,
  canAttack,
  damage,
  detectCells,
  draculaUnitRules,
  FRAME_SECONDS,
  footprint,
  MELEE_ROLL,
  misfires,
  SHOT_ROLL,
  shotAccuracyFactor,
  takenGoal,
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
    expect(unitStats(tables, 0).sight).toBe(2);
    expect(unitStats(tables, 1).sight).toBe(4);
    expect(unitStats(tables, 1, true).sight).toBe(5);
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
    expect(unitStats(tables, 3)).toMatchObject({ defence: 7, speed: 4 });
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

/** A random source that rolls `face` (1-based) on a die of `sides`. */
const rolls = (face: number, sides: number) => () => (face - 1) / sides;

describe('Dracula damage', () => {
  const swordsman = (
    side: 0 | 1,
    extra: Partial<BattleEntity> = {}
  ): BattleEntity => testUnit(side, 0, 0, { attack: 4, defence: 5 }, extra);

  it('rolls attack + 1..6 in melee, less the defence (FUN_00459ee0, FUN_0045b4d0)', () => {
    // a swordsman (attack 4) hitting a swordsman (defence 5) does 0 to 5
    const hits = [1, 2, 3, 4, 5, 6].map((f) =>
      damage(swordsman(0), swordsman(1), rolls(f, MELEE_ROLL))
    );
    expect(hits).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('rolls attack + 1..10 for a shot that hits (FUN_00455c10)', () => {
    // a crossbowman's bolt (attack 3, range 8) at a knight (defence 7)
    const bolt = testUnit(0, 0, 0, { attack: 3, range: 8 });
    const knight = testUnit(1, 0, 0, { defence: 7 });
    expect(damage(bolt, knight, rolls(1, SHOT_ROLL))).toBe(0);
    expect(damage(bolt, knight, rolls(4, SHOT_ROLL))).toBe(0);
    expect(damage(bolt, knight, rolls(5, SHOT_ROLL))).toBe(1);
    expect(damage(bolt, knight, rolls(10, SHOT_ROLL))).toBe(6);
  });

  it('deals nothing when the defence takes the whole roll', () => {
    const weak = testUnit(0, 0, 0, { attack: 0 });
    const wall = testUnit(1, 0, 0, { defence: 50 });
    expect(damage(weak, wall, rolls(6, MELEE_ROLL))).toBe(0);
  });

  describe('the blow counter (unit+8, FUN_00459ee0, FUN_00455c10)', () => {
    /** A target no defence helps, so the damage is the roll. */
    const bare = () => testUnit(1, 0, 0, { defence: 0 });
    /** Hits `n` times at the top of the die and returns the damage of each. */
    const strikes = (
      n: number,
      attacker: BattleEntity,
      sides: number
    ): number[] =>
      Array.from({ length: n }, () =>
        damage(attacker, bare(), rolls(sides, sides))
      );

    it('gives no bonus for 15 blows, and 1.25 times the roll from the 16th', () => {
      // attack 4 + 1 + 5 = 10 on the top of the die
      const sword = swordsman(0);
      const damages = strikes(17, sword, MELEE_ROLL);
      expect(damages.slice(0, 15)).toEqual(Array(15).fill(10));
      // __ftol(10 * 1.25) = 12 (12.5 truncated)
      expect(damages.slice(15)).toEqual([12, 12]);
      expect(sword.blows).toBe(17);
    });

    it('truncates the multiplied roll', () => {
      const veteran = swordsman(0, { blows: VETERAN_BLOWS });
      // attack 4 + 1 + 0..5 = 5..10, times 1.25 = 6.25 7.5 8.75 10 11.25 12.5
      const damages = [1, 2, 3, 4, 5, 6].map((f) => {
        veteran.blows = VETERAN_BLOWS;
        return damage(veteran, bare(), rolls(f, MELEE_ROLL));
      });
      expect(damages).toEqual([6, 7, 8, 10, 11, 12]);
    });

    it('multiplies a shot that hits the same way, from the 16th', () => {
      // attack 3 + 1 + 9 = 13 on the top of the die, 16.25 truncated to 16
      const bolt: BattleEntity = testUnit(0, 0, 0, { attack: 3, range: 8 });
      const damages = strikes(16, bolt, SHOT_ROLL);
      expect(damages.slice(0, 15)).toEqual(Array(15).fill(13));
      expect(damages[15]).toBe(16);
    });

    it('multiplies the roll before the defence takes its share', () => {
      const veteran = swordsman(0, { blows: VETERAN_BLOWS });
      // 10 * 1.25 = 12 less the defence of 5, not (10 - 5) * 1.25
      expect(damage(veteran, swordsman(1), rolls(6, MELEE_ROLL))).toBe(7);
    });

    it('multiplies the berserk bonus of a melee roll as well', () => {
      const veteran = swordsman(0, {
        mind: 'berserk',
        blows: VETERAN_BLOWS,
      });
      // (10 + 2) * 1.25 = 15
      expect(damage(veteran, bare(), rolls(6, MELEE_ROLL))).toBe(15);
    });

    it('counts a crossbowman’s blow in melee like a swordsman’s', () => {
      const bolt: BattleEntity = testUnit(0, 0, 0, { attack: 3, range: 8 });
      damage(bolt, bare(), rolls(1, MELEE_ROLL), true);
      expect(bolt.blows).toBe(1);
    });

    it('leaves the shots of juggernauts, catapults and cannons out, but not their blows in melee', () => {
      for (const type of [5, 6, 7]) {
        const siege: BattleEntity = testUnit(0, 0, 0, { attack: 3, range: 8 });
        siege.blows = 40;
        siege.unit!.type = type;
        // 3 + 10 = 13, no factor and no count
        expect(damage(siege, bare(), rolls(10, SHOT_ROLL))).toBe(13);
        expect(siege.blows).toBe(40);
        // 3 + 6 = 9, times 1.25 = 11.25 -> 11
        expect(damage(siege, bare(), rolls(6, MELEE_ROLL), true)).toBe(11);
        expect(siege.blows).toBe(41);
      }
    });
  });

  it('gives a berserker 2 more in melee and 2 less defence when hit', () => {
    const berserker = swordsman(0, { mind: 'berserk' });
    const top = rolls(6, MELEE_ROLL);
    expect(damage(berserker, swordsman(1), top)).toBe(7);
    expect(damage(swordsman(1), berserker, top)).toBe(7);
    expect(damage(berserker, swordsman(1, { mind: 'berserk' }), top)).toBe(9);
    // the melee bonus is not a shooter's
    const shooter = testUnit(
      0,
      0,
      0,
      { attack: 3, range: 8 },
      {
        mind: 'berserk',
      }
    );
    expect(damage(shooter, swordsman(1), rolls(10, SHOT_ROLL))).toBe(8);
  });

  it('is what the engine combat deals with these rules, from its random source', () => {
    const rules = draculaUnitRules();
    const w = createWorld<UnitEntity>();
    const a = w.add(testUnit(0, 10, 10, { attack: 4 }));
    const b = w.add(testUnit(1, 20, 10, { defence: 2, hp: 50 }));
    a.target = b;
    // 0.99 hits (accuracy 100) and rolls a 6
    combatSystem(w, 0.016, rules, () => 0.99);
    expect(b.health!.hp).toBe(50 - (4 + 6 - 2));
  });

  it('counts a blow of the engine combat, and a shot only when it was rolled to hit', () => {
    const rules = draculaUnitRules();
    const w = createWorld<BattleEntity>();
    const sword: BattleEntity = w.add(
      testUnit(0, 10, 10, { attack: 4, hp: 5000 })
    );
    const foe = w.add(testUnit(1, 20, 10, { defence: 2, hp: 500 }));
    sword.target = foe;
    for (let i = 0; i < 17; i++) {
      combatSystem(w, 2, rules, () => 0.99);
    }
    expect(sword.blows).toBe(17);
    // blows 1..15 deal 4 + 6 - 2 = 8; the 16th and 17th (10 * 1.25 = 12) 10
    expect(foe.health!.hp).toBe(500 - 15 * 8 - 2 * 10);

    const bow: BattleEntity = w.add(
      testUnit(0, 10, 50, { attack: 3, range: 8, reload: 1, accuracy: 50 })
    );
    bow.unit!.type = 1;
    bow.target = w.add(testUnit(1, 50, 50, { hp: 500 }));
    // 0.99 is above the accuracy of 50: the bolt misses and nothing is counted
    combatSystem(w, 2, rules, () => 0.99);
    expect(bow.blows).toBeUndefined();
    // 0.1 hits
    combatSystem(w, 2, rules, () => 0.1);
    expect(bow.blows).toBe(1);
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
  it('are units with more than 15 blows and shots', () => {
    const e: BattleEntity = testUnit(0, 0, 0);
    expect(isVeteran(e)).toBe(false);
    e.blows = VETERAN_BLOWS;
    expect(isVeteran(e)).toBe(false);
    e.blows = VETERAN_BLOWS + 1;
    expect(isVeteran(e)).toBe(true);
  });
});

describe('firing reach and reload tables (FUN_0045a520)', () => {
  const real = (
    JSON.parse(
      readFileSync('public/assets/shared/gamedata.json', 'utf8')
    ) as GameData
  ).units;
  const shooters = [1, 5, 6, 7] as const;

  it('reaches 2 * 0x492518 cells for every shooter type and level', () => {
    // Table values: crossbowman [4, 5], juggernaut [1, 1], archer-like 6 and 7 [4, 5].
    expect(shooters.map((k) => real.statA[k])).toEqual([
      [4, 5],
      [1, 1],
      [4, 5],
      [4, 5],
    ]);
    for (const k of shooters) {
      expect(unitStats(real, k).range).toBe(2 * real.statA[k][0]);
      expect(unitStats(real, k, true).range).toBe(2 * real.statA[k][1]);
    }
    expect(unitStats(real, 1).range).toBe(8);
    expect(unitStats(real, 1, true).range).toBe(10);
  });

  it('reloads once the frames since the last shot pass 8 * 0x4925a8', () => {
    const frames = (k: 1 | 5 | 6 | 7, upgraded: boolean) =>
      Math.round(unitStats(real, k, upgraded).reload / FRAME_SECONDS);
    // Reload entries: crossbowman [8, 8], juggernaut [3, 2], 6 [10, 8], 7 [7, 5];
    // the combat code reads the first column only, whatever the armament.
    expect(frames(1, false)).toBe(8 * 8 + 1);
    expect(frames(5, false)).toBe(25);
    expect(frames(6, false)).toBe(81);
    expect(frames(7, false)).toBe(57);
    for (const k of shooters) expect(frames(k, true)).toBe(frames(k, false));
  });

  it('leaves melee units with no firing reach', () => {
    for (const k of [0, 3, 8] as const) {
      expect(unitStats(real, k).range).toBe(0);
    }
  });
});

describe('selected units (FUN_00456df0)', () => {
  const u = (side: 0 | 1, extra: Partial<UnitEntity> = {}): UnitEntity => ({
    ...testUnit(side, 10, 10),
    ...extra,
  });
  it('only a selected player unit that is not on guard looks next to it', () => {
    expect(adjacentOnly(u(0, { selected: true }))).toBe(true);
    expect(adjacentOnly(u(0))).toBe(false);
    expect(adjacentOnly(u(0, { selected: true, hold: true }))).toBe(false);
    expect(adjacentOnly(u(1, { selected: true }))).toBe(false);
    expect(draculaUnitRules().adjacentOnly).toBe(adjacentOnly);
  });

  it('a selected catapult next to an enemy hits it in melee, no shot', () => {
    const rules = draculaUnitRules();
    const base = testUnit(0, 10, 10);
    const w = createWorld<UnitEntity>();
    const catapult = w.add({
      ...base,
      selected: true,
      unit: { ...base.unit!, type: 6 },
      stats: { ...base.stats!, range: 12, attack: 6, reload: 1 },
    });
    const foe = w.add(testUnit(1, 10 + CELL_PX, 10));
    targetingSystem(w, rules, FRAME_SECONDS);
    expect(catapult.target).toBe(foe);
    const events: UnitEvent[] = [];
    combatSystem(w, FRAME_SECONDS, rules, () => 0, events);
    expect(events[0].kind).toBe('melee');
    expect([...w.with('projectile')]).toHaveLength(0);
    // The melee roll, not the shot roll: attack + 1 + rand(6), no defence.
    expect(foe.health!.hp).toBe(foe.health!.max - 7 + foe.stats!.defence);
  });
});

describe('shot accuracy (FUN_0045a520)', () => {
  const shooter = (blows: number): BattleEntity => ({
    ...testUnit(0, 10, 10, { range: 8, accuracy: 80 }),
    blows,
  });

  it('is 1.25 for a shooter below 15 blows, and 1.25 again at close range', () => {
    const reachPx = 160;
    expect(shotAccuracyFactor(shooter(0), reachPx, reachPx)).toBe(1.25);
    expect(shotAccuracyFactor(shooter(14), 79, reachPx)).toBe(1.25 * 1.25);
    // Exactly half the reach is not closer than half.
    expect(shotAccuracyFactor(shooter(14), 80, reachPx)).toBe(1.25);
  });

  it('is 1 at 15 blows or more and beyond half the reach', () => {
    expect(shotAccuracyFactor(shooter(15), 100, 160)).toBe(1);
    expect(shotAccuracyFactor(shooter(16), 100, 160)).toBe(1);
  });

  it('is only the close-range factor for a veteran at close range', () => {
    expect(shotAccuracyFactor(shooter(16), 10, 160)).toBe(1.25);
  });

  it('reaches the hit roll: 80 becomes 100 for a novice, so any roll hits', () => {
    const rules = draculaUnitRules();
    const w = createWorld<UnitEntity>();
    const s = w.add({
      ...testUnit(0, 10, 10, { range: 8, accuracy: 80 }),
      blows: 0,
    } as UnitEntity);
    const b = w.add(testUnit(1, 100, 10));
    s.target = b;
    combatSystem(w, 0.016, rules, () => 0.99);
    expect([...w.with('projectile')][0].projectile.target).toBe(b);
    // The same shot by a veteran at long range misses a 0.99 roll.
    const v = w.add({
      ...testUnit(0, 10, 50, { range: 8, accuracy: 80 }),
      blows: 20,
    } as UnitEntity);
    v.target = b;
    combatSystem(w, 0.016, rules, () => 0.99);
    expect(
      [...w.with('projectile')].filter((p) => p.projectile.by === v)[0]
        .projectile.target
    ).toBeUndefined();
  });
});

describe('a goal that is taken (FUN_004580e0)', () => {
  const goal = { x: 100, y: 100 };
  const free = () => false;
  const low = () => 0;
  const high = () => 0.999;

  it('moves by up to 1 cell on each axis, for a 2x2 unit by up to 2', () => {
    expect(takenGoal(1, goal, 8, free, low)).toEqual({ x: 99, y: 99 });
    expect(takenGoal(1, goal, 8, free, () => 0.5)).toEqual(goal);
    expect(takenGoal(1, goal, 8, free, high)).toEqual({ x: 101, y: 101 });
    expect(takenGoal(2, goal, 12, free, low)).toEqual({ x: 98, y: 98 });
    expect(takenGoal(2, goal, 12, free, high)).toEqual({ x: 102, y: 102 });
  });

  it('stays with fewer than 4 of the 8 cells around empty, 6 of 12 for a 2x2 unit', () => {
    expect(takenGoal(1, goal, 3, free, low)).toBeUndefined();
    expect(takenGoal(1, goal, 4, free, low)).toBeDefined();
    expect(takenGoal(2, goal, 5, free, low)).toBeUndefined();
    expect(takenGoal(2, goal, 6, free, low)).toBeDefined();
  });

  it('keeps to 1..0xfe, 1..0xfd for a 2x2 unit', () => {
    expect(takenGoal(1, { x: 0, y: 1 }, 8, free, low)).toEqual({ x: 1, y: 1 });
    const edge = { x: 255, y: 254 };
    expect(takenGoal(1, edge, 8, free, high)).toEqual({ x: 0xfe, y: 0xfe });
    expect(takenGoal(2, edge, 12, free, high)).toEqual({ x: 0xfd, y: 0xfd });
  });

  it('moves one cell along x inside a building, whatever the room', () => {
    const inside = { ...OPEN_TERRAIN, elevated: () => true };
    const at = (taken: (c: { x: number }) => boolean) =>
      takenGoal(1, goal, 1, taken, low, inside);
    expect(at(free)).toEqual({ x: 101, y: 100 });
    expect(at((c) => c.x > 100)).toEqual({ x: 99, y: 100 });
    expect(at(() => true)).toBeUndefined();
    // A 2x2 unit goes by the ordinary rule there.
    expect(takenGoal(2, goal, 12, free, low, inside)).toEqual({ x: 98, y: 98 });
  });
});
