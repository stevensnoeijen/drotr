import { describe, expect, it } from 'vitest';

import {
  bridgeTier,
  buildableKinds,
  buildPrice,
  selectableStyle,
  repairCost,
  shortVoice,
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
    expect(repairCost(3, 0, 2)).toEqual({
      gold: 1100,
      material: 275,
      weeks: 16,
    });
    expect(repairCost(3, 0, 1)).toEqual({
      gold: 550,
      material: 137,
      weeks: 8,
    });
    // bridges and towers have no strength in the EXE: always the full share
    expect(repairCost(0, 0, 1)).toEqual({ gold: 5, material: 2, weeks: 1 });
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
