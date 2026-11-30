import { describe, expect, it } from 'vitest';

import { testUnit, testUnitRules } from '~/test/unit-fixtures';

import { createWorld } from '../ecs/world';
import type { Stance, UnitEntity } from './entity';
import { breakPoint, engageRange, leash } from './rules';
import { combatSystem, movementSystem, targetingSystem } from './systems';

const rules = testUnitRules();
const unit = (side: 0 | 1, x: number, y: number, mind?: Stance) =>
  testUnit(side, x, y, {}, { mind });
const open = () => true;

describe('stances', () => {
  it('normal units walk up to an enemy that comes within sight and attack it', () => {
    const w = createWorld<UnitEntity>();
    const a = w.add(unit(0, 10, 10));
    const foe = w.add(unit(1, 10 + rules.sight - 20, 10));
    targetingSystem(w, rules);
    expect(a.target).toBe(foe);
    for (let i = 0; i < 200; i++) {
      targetingSystem(w, rules);
      movementSystem(w, 0.05, rules, open);
    }
    expect(
      Math.hypot(
        a.position!.x - foe.position!.x,
        a.position!.y - foe.position!.y
      )
    ).toBeLessThan(40);
  });

  it('berserkers engage from further away; cowards do not go looking for a fight', () => {
    const w = createWorld<UnitEntity>();
    const b = w.add(unit(0, 10, 10, 'berserk'));
    const c = w.add(unit(0, 10, 400, 'coward'));
    w.add(unit(1, 10 + rules.sight * 1.3, 10));
    w.add(unit(1, 10 + 60, 400));
    targetingSystem(w, rules);
    expect(b.target).toBeDefined();
    expect(c.target).toBeUndefined();
  });

  it('a coward runs from the first hit, a normal unit turns on its attacker', () => {
    const w = createWorld<UnitEntity>();
    const foe = w.add(unit(1, 30, 10));
    const c = w.add(unit(0, 10, 10, 'coward'));
    foe.target = c;
    combatSystem(w, 0.1, rules, () => 0);
    expect(c.flee).toBeDefined();
    expect(c.target).toBeUndefined();

    const w2 = createWorld<UnitEntity>();
    const foe2 = w2.add(unit(1, 30, 10));
    const n = w2.add(unit(0, 10, 10));
    foe2.target = n;
    combatSystem(w2, 0.1, rules, () => 0);
    expect(n.target).toBe(foe2);
    expect(n.flee).toBeUndefined();
  });

  it('a fleeing unit plans a path away from the threat', () => {
    const w = createWorld<UnitEntity>();
    const c = w.add(unit(0, 100, 100, 'coward'));
    c.flee = { x: 60, y: 100 };
    movementSystem(w, 0.01, rules, open);
    expect(c.flee).toBeUndefined();
    expect(c.forcedMove).toBe(true);
    expect(c.path!.at(-1)!.x).toBeGreaterThan(5 + rules.fleeCells - 1);
  });

  it('a normal unit breaks once badly hurt; a berserker never does', () => {
    const hurt = (mind: Stance) => {
      const w = createWorld<UnitEntity>();
      const foe = w.add(testUnit(1, 30, 10, { attack: 18 }));
      const e = w.add(testUnit(0, 10, 10, { defence: 0 }, { mind }));
      e.target = foe;
      e.ordered = true;
      foe.target = e;
      combatSystem(w, 0.1, rules, () => 0);
      return e;
    };
    expect(hurt('normal').flee).toBeDefined(); // 2 of 20 hp left, below 25%
    expect(hurt('berserk').flee).toBeUndefined();
  });

  it('derives engage range, leash and break point from the stance rules', () => {
    const coward = unit(0, 0, 0, 'coward');
    const berserk = unit(0, 0, 0, 'berserk');
    const normal = unit(0, 0, 0);
    expect(engageRange(coward, rules)).toBe(rules.meleeReach);
    expect(engageRange(normal, rules)).toBe(rules.sight);
    expect(engageRange(berserk, rules)).toBe(rules.sight * 1.5);
    expect(leash(berserk, rules)).toBe(Infinity);
    expect(leash(normal, rules)).toBeCloseTo(rules.sight * 1.6);
    expect(breakPoint(coward, rules)).toBe(0.75);
  });
});
