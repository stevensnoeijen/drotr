import { describe, expect, it } from 'vitest';

import {
  bridgeTier,
  buildableKinds,
  buildPrice,
  damageCount,
  damageShare,
  incomeFactor,
  raisedIncome,
  selectableStyle,
  repairCost,
  shortVoice,
  strength,
  upgradeCost,
} from './construction';

describe('construction prices from the EXE', () => {
  it('puts the 42 bridge pieces in three price tiers', () => {
    const tiers = Array.from({ length: 42 }, (_, i) => bridgeTier(i));
    expect(tiers.filter((t) => t === 0)).toHaveLength(13);
    expect(tiers.filter((t) => t === 1)).toHaveLength(14);
    expect(tiers.filter((t) => t === 2)).toHaveLength(15);
    expect(buildPrice(0, 0)).toEqual({ gold: 5, material: 2, weeks: 1 });
    expect(buildPrice(0, 17)).toEqual({ gold: 10, material: 5, weeks: 2 });
    expect(buildPrice(0, 41)).toEqual({ gold: 20, material: 8, weeks: 3 });
  });
  it('prices towers, fortifications and strongholds', () => {
    expect(buildPrice(1, 2)).toEqual({ gold: 50, material: 10, weeks: 4 });
    expect(buildPrice(2, 4)).toEqual(buildPrice(2, 1));
    expect(buildPrice(2, 2)).toEqual({ gold: 750, material: 150, weeks: 12 });
    expect(buildPrice(3, 4)).toEqual({ gold: 1700, material: 255, weeks: 22 });
  });
  it('charges 1.1 times the damaged share for a repair, at least 1 each', () => {
    // a fortification of style 0 has strength 14280: half of it damaged
    expect(repairCost(2, 0, 7140)).toEqual({
      gold: 137,
      material: 27,
      weeks: 4,
    });
    // the largest stronghold, all of its strength
    expect(repairCost(3, 2, 112455)).toEqual({
      gold: 2310,
      material: 528,
      weeks: 27,
    });
    // the hits add up past the strength: twice the price
    expect(repairCost(2, 0, 28560)).toEqual({
      gold: 550,
      material: 110,
      weeks: 17,
    });
    // one point of damage: each figure at least 1
    expect(repairCost(3, 0, 1)).toEqual({ gold: 1, material: 1, weeks: 1 });
    // bridges and towers have no strength in the EXE: always the full share
    expect(repairCost(0, 0, 1)).toEqual({ gold: 5, material: 2, weeks: 1 });
    expect(repairCost(1, 2, 60)).toEqual({ gold: 55, material: 11, weeks: 4 });
  });
  it('counts the damage of a save from before the counter as half or all of the strength', () => {
    expect(damageCount(2, 1, { total: 500, tiles: [] })).toBe(500);
    expect(damageCount(2, 1, { total: 0, tiles: [], legacy: 1 })).toBe(9817);
    expect(damageCount(3, 2, { total: 0, tiles: [], legacy: 2 })).toBe(112455);
    // a tower has no strength, but its damage is still more than none
    expect(damageCount(1, 0, { total: 0, tiles: [], legacy: 2 })).toBe(1);
  });
  it('weighs the damage against the strength of the architecture', () => {
    expect(strength(2, 0)).toBe(14280);
    expect(strength(2, 4)).toBe(strength(2, 1));
    expect(strength(3, 5)).toBe(112455);
    expect(strength(0, 3)).toBe(0);
    expect(strength(1, 0)).toBe(0);
    expect(damageShare(3, 1, 60945 / 4)).toBe(0.25);
    expect(damageShare(1, 0, 1)).toBe(1);
  });
  it('charges 1.25 times the price difference for an upgrade', () => {
    expect(upgradeCost({ kind: 3, style: 0 }, { kind: 3, style: 5 })).toEqual({
      gold: 1875,
      material: 312,
      weeks: 15,
    });
  });
});

describe('what the architecture level allows', () => {
  it('opens bridge, tower, fortification and stronghold in turn', () => {
    expect(buildableKinds(1)).toEqual([0]);
    expect(buildableKinds(2)).toEqual([0, 1]);
    expect(buildableKinds(3)).toEqual([0, 1, 2]);
    expect(buildableKinds(4)).toEqual([0, 1, 2, 3]);
  });
  it('offers one bridge tier at level 1 and all three from level 2', () => {
    const open = (a: number) =>
      Array.from({ length: 42 }, (_, i) => i).filter((i) =>
        selectableStyle(0, i, a)
      ).length;
    expect(open(1)).toBe(13);
    expect(open(2)).toBe(42);
  });
  it('offers three fortification styles and six stronghold styles', () => {
    const count = (k: 2 | 3) =>
      [0, 1, 2, 3, 4, 5].filter((i) => selectableStyle(k, i, 4)).length;
    expect(count(2)).toBe(3);
    expect(count(3)).toBe(6);
  });
});

describe('the council voice for an order that cannot be paid (FUN_00433843)', () => {
  const price = { gold: 100, material: 50, weeks: 2 };
  it('says 0x11 when short of materials, 0x12 of gold, 0x13 of both', () => {
    expect(shortVoice({ gold: 100, material: 49 }, price)).toBe(0x11);
    expect(shortVoice({ gold: 99, material: 50 }, price)).toBe(0x12);
    expect(shortVoice({ gold: 99, material: 49 }, price)).toBe(0x13);
  });
  it('says nothing when gold and materials cover the cost', () => {
    expect(shortVoice({ gold: 100, material: 50 }, price)).toBeUndefined();
  });
});

describe('the income a finished building adds (FUN_0043ebfb, factor 0x48e9f0)', () => {
  it('gives fortification styles 0..2 and stronghold styles 0..5 their factor', () => {
    expect([0, 1, 2].map((st) => incomeFactor(2, st))).toEqual([
      1.05, 1.07, 1.1,
    ]);
    expect([0, 1, 2, 3, 4, 5].map((st) => incomeFactor(3, st))).toEqual([
      1.2, 1.32, 1.4, 1.25, 1.35, 1.45,
    ]);
  });
  it('gives bridges, towers and fortification styles 3..5 none', () => {
    expect(incomeFactor(0, 0)).toBeUndefined();
    expect(incomeFactor(0, 41)).toBeUndefined();
    expect(incomeFactor(1, 2)).toBeUndefined();
    expect([3, 4, 5].map((st) => incomeFactor(2, st))).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
  it('multiplies all four incomes and rounds to the nearest', () => {
    // 31.5 and 10.5 round up, 5.25 down; truncating would give 31 and 10
    expect(
      raisedIncome({ gold: 30, material: 10, men: 5, food: 20 }, 1.05)
    ).toEqual({ gold: 32, material: 11, men: 5, food: 21 });
    expect(
      raisedIncome({ gold: 10, material: 3, men: 0, food: 7 }, 1.45)
    ).toEqual({ gold: 15, material: 4, men: 0, food: 10 });
  });
  it('leaves the income as it is at a factor of 1', () => {
    const inc = { gold: 17, material: 4, men: 3, food: 9 };
    expect(raisedIncome(inc, 1)).toEqual(inc);
  });
});
