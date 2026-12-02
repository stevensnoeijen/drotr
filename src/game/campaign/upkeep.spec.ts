import { describe, expect, it } from 'vitest';

import { armyRecords, chargeFood, FOOD_COST, sultanUpkeep } from './upkeep';
import type { CountyState } from './state';

const county = (
  owner: CountyState['owner'],
  army: CountyState['army']
): CountyState => ({ owner, army, training: {} });
/** A county list of 12 where only the given ones are not the Sultan's empty ones. */
const world = (given: Record<number, CountyState>) =>
  Array.from({ length: 12 }, (_, i) => given[i] ?? county('sultan', {}));

describe('army records', () => {
  it('count a group of five swordsmen or crossbowmen as one army, everything else per unit', () => {
    expect(armyRecords(0, 10)).toBe(2);
    expect(armyRecords(1, 11)).toBe(3);
    expect(armyRecords(3, 4)).toBe(4);
    expect(armyRecords(7, 0)).toBe(0);
  });
});

describe('food upkeep', () => {
  it('costs one food per army of swordsmen, crossbowmen and spies, two for the rest', () => {
    expect(FOOD_COST).toEqual({ 0: 1, 1: 1, 3: 2, 5: 2, 6: 2, 7: 2, 8: 1 });
    // 10 swordsmen (2) + 5 crossbowmen (1) + 2 knights (4) + a cannon (2) + a spy (1)
    const counties = world({
      3: county('player', { 0: 10, 1: 5, 3: 2, 7: 1, 8: 1 }),
    });
    expect(chargeFood(counties, 100, () => 0)).toEqual({ food: 90 });
  });
  it('ignores the Sultan’s armies and charges every county of ours', () => {
    const counties = world({
      0: county('sultan', { 0: 100 }),
      3: county('player', { 0: 5 }),
      9: county('player', { 3: 1 }),
    });
    expect(chargeFood(counties, 10, () => 0).food).toBe(10 - 1 - 2);
  });
  it('lets the food run out without desertion while the dice stay high', () => {
    const counties = world({ 3: county('player', { 0: 20, 3: 2 }) });
    expect(chargeFood(counties, 3, () => 0.99)).toEqual({ food: -5 });
  });
  it('desert one army in a county of ours on a low roll once the food is gone, and stop charging', () => {
    const counties = world({
      3: county('player', { 0: 10 }),
      9: county('player', { 0: 5 }),
    });
    // the second army of swordsmen in Fagaras empties the 2 food and the roll deserts
    const r = chargeFood(counties, 2, () => 0.2);
    expect(r).toEqual({
      food: 0,
      deserted: { county: 3, kind: 0, units: 5 },
    });
  });
  it('takes the first army of the county, swordsmen before crossbowmen before knights', () => {
    const counties = world({ 9: county('player', { 3: 2, 1: 3 }) });
    expect(chargeFood(counties, 0, () => 0).deserted).toEqual({
      county: 9,
      kind: 1,
      units: 3,
    });
    const knights = world({ 9: county('player', { 3: 2 }) });
    expect(chargeFood(knights, 0, () => 0).deserted).toEqual({
      county: 9,
      kind: 3,
      units: 1,
    });
  });
  it('never takes an army from the Sultan or an empty county', () => {
    const counties = world({
      0: county('sultan', { 0: 50 }),
      1: county('player', {}),
      5: county('player', { 0: 5 }),
    });
    for (let i = 0; i < 12; i++) {
      const r = chargeFood(counties, 0, () => i / 24);
      expect(r.deserted?.county).toBe(5);
    }
  });
  it('leaves the other armies uncharged after a desertion', () => {
    const counties = world({
      2: county('player', { 3: 1 }),
      3: county('player', { 3: 40 }),
    });
    // 1 food: the first knight (2) empties it, the roll deserts, the other 40 knights cost nothing
    expect(chargeFood(counties, 1, () => 0).food).toBe(-1);
  });
});

describe('the Sultan’s upkeep', () => {
  it('is a gold per army of swordsmen, crossbowmen, knights and juggernauts; artillery is free', () => {
    const counties = world({
      0: county('sultan', { 0: 12, 1: 5, 3: 4, 5: 2, 6: 9, 7: 9 }),
      1: county('player', { 0: 50 }),
    });
    expect(sultanUpkeep(counties)).toBe(3 + 1 + 4 + 2);
  });
});
