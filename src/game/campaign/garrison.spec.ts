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
