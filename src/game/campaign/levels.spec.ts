import { describe, expect, it } from 'vitest';

import {
  ARMAMENT_NEEDED,
  advanceUpgrades,
  canCancelUpgrade,
  canUpgrade,
  toggleUpgrade,
  upgradeGold,
  upgradeWeeks,
  upgradedKinds,
  withLevels,
} from './levels';
import type { GameState } from './state';

const game = (over: Partial<GameState> = {}): GameState =>
  ({
    version: 1,
    week: 1,
    year: 1456,
    res: { gold: 1000, material: 0, men: 0, food: 0 },
    sultan: { gold: 0, material: 0, men: 0, food: 0 },
    armament: 1,
    architecture: 1,
    counties: [],
    orders: [],
    battles: [],
    log: [],
    ...over,
  }) as GameState;

describe('armament and architecture levels', () => {
  it('price each step by the current level, as in the EXE tables', () => {
    expect(
      [1, 2, 3, 4].map((a) => upgradeGold(game({ armament: a }), 'armament'))
    ).toEqual([150, 200, 250, 300]);
    expect(
      [1, 2, 3, 4].map((a) => upgradeWeeks(game({ armament: a }), 'armament'))
    ).toEqual([7, 9, 11, 13]);
    expect(
      [1, 2, 3].map((a) =>
        upgradeGold(game({ architecture: a }), 'architecture')
      )
    ).toEqual([200, 250, 300]);
    expect(
      [1, 2, 3].map((a) =>
        upgradeWeeks(game({ architecture: a }), 'architecture')
      )
    ).toEqual([8, 10, 13]);
  });
  it('pay up front and refund in full only in the week they were paid', () => {
    let s = toggleUpgrade(game(), 'armament');
    expect(s.res.gold).toBe(850);
    expect(canCancelUpgrade(s, 'armament')).toBe(true);
    expect(toggleUpgrade(s, 'armament').res.gold).toBe(1000);
    s = { ...s, ...advanceUpgrades(s) };
    expect(canCancelUpgrade(s, 'armament')).toBe(false);
    expect(toggleUpgrade(s, 'armament')).toBe(s);
  });
  it('run one upgrade per track and need the gold', () => {
    const s = toggleUpgrade(game(), 'armament');
    expect(canUpgrade(s, 'armament')).toBe(false);
    expect(canUpgrade(s, 'architecture')).toBe(true);
    const poor = game({ res: { gold: 149, material: 0, men: 0, food: 0 } });
    expect(toggleUpgrade(poor, 'armament')).toBe(poor);
  });
  it('stop at armament 5 and architecture 4', () => {
    expect(canUpgrade(game({ armament: 5 }), 'armament')).toBe(false);
    expect(canUpgrade(game({ architecture: 4 }), 'architecture')).toBe(false);
    expect(canUpgrade(game({ armament: 4 }), 'armament')).toBe(true);
  });
  it('raise the level after as many week ends as the table says', () => {
    let s = toggleUpgrade(game({ armament: 4 }), 'armament'); // 13 weeks
    for (let i = 0; i < 12; i++) s = { ...s, ...advanceUpgrades(s) };
    expect(s.armament).toBe(4);
    const last = advanceUpgrades(s);
    expect(last.armament).toBe(5);
    expect(last.raised).toEqual(['armament']);
    expect(last.upgrading.armament).toBe(0);
  });
  it('bring older saves to valid levels', () => {
    const old = { ...game(), armament: 3 } as Partial<GameState>;
    delete old.architecture;
    expect(withLevels(old as GameState)).toMatchObject({
      armament: 3,
      architecture: 1,
    });
    expect(withLevels(game({ armament: 9 })).armament).toBe(5);
  });
});

describe('what armament unlocks and improves', () => {
  it('opens up the units level by level', () => {
    const trainable = (a: number) =>
      Object.entries(ARMAMENT_NEEDED)
        .filter(([, n]) => n <= a)
        .map(([k]) => +k);
    expect(trainable(1)).toEqual([0, 1, 5]);
    expect(trainable(2)).toEqual([0, 1, 3, 5, 8]);
    expect(trainable(3)).toEqual([0, 1, 3, 5, 6, 8]);
    expect(trainable(4)).toEqual([0, 1, 3, 5, 6, 7, 8]);
    expect(trainable(5)).toEqual(trainable(4));
  });
  it('moves more unit types to their upgraded stats at each level', () => {
    expect(upgradedKinds(1)).toEqual([]);
    expect(upgradedKinds(2)).toEqual([5]);
    expect(upgradedKinds(3)).toEqual([0, 1, 3, 5]);
    expect(upgradedKinds(4)).toEqual([0, 1, 3, 5, 6]);
    expect(upgradedKinds(5)).toEqual([0, 1, 3, 5, 6, 7, 8]);
  });
});
