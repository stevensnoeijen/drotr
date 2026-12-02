import { describe, expect, it } from 'vitest';

import { KINDS, type GameData } from '../data/gamedata';
import {
  statBars,
  trainable,
  weeklyIncome,
  withAccounts,
} from './council-view';
import type { GameState } from './state';

const col = (v: number[]) =>
  Object.fromEntries(
    KINDS.map((k, i) => [k, [v[i % v.length], v[i % v.length]]])
  );

describe('statBars', () => {
  it('shows no bar for zero, and one to five bars scaled to the best unit', () => {
    const c = col([0, 10, 5, 1]);
    expect(statBars(c, KINDS[0])).toBe(0);
    expect(statBars(c, KINDS[1])).toBe(5);
    expect(statBars(c, KINDS[2])).toBe(3);
    expect(statBars(c, KINDS[3])).toBe(1);
  });
});

describe('trainable', () => {
  it('lists the kinds the armament level allows', () => {
    const a = trainable({ armament: 1 } as GameState);
    const b = trainable({ armament: 3 } as GameState);
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(a.length);
  });
});

describe('withAccounts', () => {
  const base = { week: 2, year: 1456 } as GameState;
  it('turns the last week of the chronicle into a message', () => {
    const g = withAccounts({
      ...base,
      log: ['old', '— Week 2, 1456 —', 'a', 'b'],
    });
    expect(g.messages).toEqual([{ title: 'Week 2, 1456', lines: ['a', 'b'] }]);
  });
  it('adds nothing for a quiet week', () => {
    const s = { ...base, log: ['— Week 2, 1456 —'] };
    expect(withAccounts(s)).toBe(s);
  });
});

describe('weeklyIncome', () => {
  it('sums the income of the counties we hold', () => {
    const gd = {
      counties: [
        { income: { gold: 5, material: 1, men: 2, food: 3 } },
        { income: { gold: 7, material: 1, men: 1, food: 1 } },
      ],
    } as unknown as GameData;
    const g = {
      counties: [{ owner: 'player' }, { owner: 'sultan' }],
    } as GameState;
    expect(weeklyIncome(gd, g)).toEqual({
      gold: 5,
      material: 1,
      men: 2,
      food: 3,
    });
  });
});
