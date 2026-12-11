import { describe, expect, it } from 'vitest';

import { testUnit as unit, testUnitRules } from '~/test/unit-fixtures';

import { Anim } from './entity';
import { hit, type UnitEvent } from './systems';

describe('hit', () => {
  it('kills a unit brought to 0 hit points and records the death', () => {
    const rules = testUnitRules();
    const events: UnitEvent[] = [];
    const t = unit(0, 10, 10);
    hit(t, 20, rules, undefined, events);
    expect(t.dying).toBe(rules.animation.dieSeconds);
    expect(t.unit!.anim).toBe(Anim.Die);
    expect(events.map((e) => e.kind)).toEqual(['death']);
  });

  it('leaves an invulnerable unit untouched, with no reaction either', () => {
    const rules = testUnitRules({ invulnerable: (e) => e.unit!.side === 0 });
    const events: UnitEvent[] = [];
    const t = unit(0, 10, 10);
    const attacker = unit(1, 30, 10);
    hit(t, 999, rules, attacker, events);
    expect(t.health!.hp).toBe(20);
    expect(t.dying).toBeUndefined();
    expect(t.target).toBeUndefined();
    expect(events).toEqual([]);
    const other = unit(1, 50, 10);
    hit(other, 999, rules, t, events);
    expect(other.dying).toBeDefined();
  });
});
