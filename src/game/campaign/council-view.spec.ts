import { describe, expect, it } from 'vitest';

import type { GameData } from '../data/gamedata';
import { trainable, weeklyIncome, withAccounts } from './council-view';
import type { GameState } from './state';

describe('trainable', () => {
  const rows = (armament: number) =>
    trainable({ armament } as GameState).map(String);
  it('follows the EXE rows per armament level', () => {
    expect(rows(1)).toEqual(['0', '1', '5']);
    expect(rows(2)).toEqual(['0', '1', '3', '5', '8']);
    expect(rows(3)).toEqual(['0', '1', '3', '5', '6', '8']);
    expect(rows(4)).toEqual(['0', '1', '3', '5', '6', '7', '8']);
    expect(rows(5)).toEqual(rows(4));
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
