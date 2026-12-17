import { describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';

import type { GameData } from '../data/gamedata';
import {
  composeGroup,
  garrison,
  garrisonPoints,
  openingPoints,
  roll,
} from './garrison';
import { newGame, type Army } from './state';

// The game data comes from the CD's DRACULA.EXE: without the CD these tests skip.
const gd = cdGameData() as GameData;
const withCd = describe.runIf(hasCdGameData());
const RASOVA = 8;

/** A seeded generator so the random garrisons are repeatable. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('garrison groups', () => {
  it('groups of five swordsmen or crossbowmen carry over what is left', () => {
    const a: Army = {};
    expect(composeGroup(a, 23, 0, () => 0.5)).toBe(3);
    expect(a).toEqual({ 0: 20 });
    const b: Army = {};
    expect(composeGroup(b, 12, 1, () => 0.5)).toBe(2);
    expect(b).toEqual({ 1: 10 });
  });
  it('mode 2 picks swordsmen or crossbowmen per group of five', () => {
    const a: Army = {};
    let i = 0;
    expect(composeGroup(a, 10, 2, () => [0.1, 0.9][i++])).toBe(0);
    expect(a).toEqual({ 0: 5, 1: 5 });
  });
  it('mode 3 raises knights, three points each', () => {
    const a: Army = {};
    expect(composeGroup(a, 11, 3, () => 0.5)).toBe(2);
    expect(a).toEqual({ 3: 3 });
  });
  it('mode 4 mixes infantry, knights and artillery and spends nearly all it is given', () => {
    for (const points of [8, 30, 100]) {
      const a: Army = {};
      const left = composeGroup(a, points, 4, seeded(points));
      expect(left).toBeLessThanOrEqual(2);
      expect(garrisonPoints(a)).toBeGreaterThanOrEqual(points - 2);
    }
  });
  it('mode 5 spends half on artillery and the rest on infantry', () => {
    const a: Army = {};
    composeGroup(a, 40, 5, seeded(3));
    expect((a[6] ?? 0) + (a[7] ?? 0)).toBeGreaterThan(0);
    expect((a[0] ?? 0) + (a[1] ?? 0) + (a[3] ?? 0)).toBeGreaterThan(0);
    const small: Army = {};
    composeGroup(small, 6, 5, seeded(3));
    expect(small[0] ?? 0).toBe(0);
    expect(small[1] ?? 0).toBe(0);
  });
  it('rolls a whole number below n', () => {
    expect(roll(() => 0.99, 6)).toBe(5);
    expect(roll(() => 0, 6)).toBe(0);
  });
});

/** A county with only the given camp classes and no buildings, so every point is raised in the field. */
const fieldOnly = (campClasses: [number, number, number, number]) =>
  ({
    buildings: [],
    counties: [{ campClasses }],
  }) as unknown as GameData;

describe('field camps of a garrison', () => {
  it('weight a camp 1, 2, 4 or 6 by its class (FUN_0041a110)', () => {
    // classes [1,0,0,1]: weights 1 + 6 = 7, 70 points share out as 10 and 60; mode 3 (knights, 3 points) with
    // a carry of 1 into the heavy camp: 3 knights, then 61 -> 20 knights, then the last carry of 1 buys none
    const army = garrison(fieldOnly([1, 0, 0, 1]), 0, 70, () => 0.5);
    expect(army).toEqual({ 3: 23 });
  });
  it("shares Rasova's 160 field points over 6 class 1 camps and 1 class 3 camp", () => {
    // Rasova [0,6,0,1]: total weight 6 * 2 + 6 = 18, share 8, 16 left over; mode 0 (five swordsmen) everywhere
    const army = garrison(fieldOnly([0, 6, 0, 1]), 0, 160, () => 0);
    expect(army).toEqual({ 0: 160 });
  });
  it('gives the class weight to each camp, not an equal share', () => {
    // classes [0,0,2,0]: total 8, 90 points -> share 11; each camp 44 in mode 0 (40, carry 4; 48 -> 45, carry 3);
    // the remainder 90 % 8 = 2 plus the carry 3 buys one more batch of five
    const army = garrison(fieldOnly([0, 0, 2, 0]), 0, 90, () => 0);
    expect(army).toEqual({ 0: 90 });
  });
  it('leave the field points unspent in a county without camps', () => {
    expect(garrison(fieldOnly([0, 0, 0, 0]), 0, 100, () => 0)).toEqual({});
  });
});

withCd('county garrisons', () => {
  it('spend the points they are given, give or take what each group cannot split', () => {
    for (const county of [0, 1, 3, RASOVA, 11]) {
      const groups =
        gd.counties[county].camps.length +
        1 +
        gd.buildings.filter((b) => b.county === county).length;
      for (let seed = 1; seed <= 20; seed++) {
        const spent = garrisonPoints(
          garrison(gd, county, 150, seeded(seed + county))
        );
        expect(spent).toBeGreaterThanOrEqual(150 - 5 * groups);
        expect(spent).toBeLessThanOrEqual(150 + 5 * groups);
      }
    }
  });
  it('put everything in the field when a county has no buildings', () => {
    const bare = {
      ...gd,
      buildings: gd.buildings.filter((b) => b.county !== 0),
    };
    const army = garrison(bare, 0, 100, () => 0); // mode 0 everywhere
    expect(army).toEqual({ 0: expect.any(Number) });
    expect(garrisonPoints(army)).toBeGreaterThan(100 - 5 * 8);
  });
  it('start at the EXE sizes, Rasova at 400 and the rest from 100 to 179', () => {
    expect(openingPoints('Rasova', () => 0.99)).toBe(400);
    expect(openingPoints('Sibiu', () => 0)).toBe(100);
    expect(openingPoints('Sibiu', () => 0.999)).toBe(179);
  });
  it('are not scaled down in a new game', () => {
    const s = newGame(gd, seeded(7));
    const points = (i: number) => garrisonPoints(s.counties[i].army);
    expect(points(RASOVA)).toBeGreaterThan(300);
    for (const i of [0, 1, 4, 11]) expect(points(i)).toBeGreaterThan(80);
    // Fagaras keeps its fixed opening
    expect(points(3)).toBe(20);
  });
});
