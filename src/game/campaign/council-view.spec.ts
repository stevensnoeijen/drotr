import { describe, expect, it } from 'vitest';

import type { GameData } from '../data/gamedata';
import {
  buildingCounts,
  graphSeries,
  trainable,
  unitCounts,
  weeklyIncome,
} from './council-view';
import type { GameState, History } from './state';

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

describe('unitCounts', () => {
  it('lists the kinds with units in ascending kind order', () => {
    // Fagaras in the original's Information tab: 6 swordsmen, 15 crossbowmen, 2 knights, a juggernaut, a catapult
    expect(unitCounts({ 6: 1, 0: 6, 5: 1, 3: 2, 1: 15 })).toEqual([
      { kind: 0, count: 2 },
      { kind: 1, count: 3 },
      { kind: 3, count: 2 },
      { kind: 5, count: 1 },
      { kind: 6, count: 1 },
    ]);
  });
  it('counts groups: ten swordsmen are two, a part group is one', () => {
    expect(unitCounts({ 0: 10, 1: 7 })).toEqual([
      { kind: 0, count: 2 },
      { kind: 1, count: 2 },
    ]);
  });
  it('leaves out kinds with no units', () => {
    expect(unitCounts({ 0: 0, 8: 3 })).toEqual([{ kind: 8, count: 3 }]);
    expect(unitCounts({})).toEqual([]);
  });
});

describe('buildingCounts', () => {
  it('counts the buildings per kind in ascending kind order', () => {
    // Fagaras: 4 bridges, 2 towers and a fortification
    const kinds = [1, 0, 2, 0, 1, 0, 0];
    expect(buildingCounts(kinds.map((kind) => ({ kind })))).toEqual([
      { kind: 0, count: 4 },
      { kind: 1, count: 2 },
      { kind: 2, count: 1 },
    ]);
  });
  it('leaves out kinds with no buildings', () => {
    expect(buildingCounts([{ kind: 3 }])).toEqual([{ kind: 3, count: 1 }]);
    expect(buildingCounts([])).toEqual([]);
  });
});

describe('graphSeries', () => {
  const week = (gold: number): History => ({
    gold,
    material: 0,
    men: 0,
    food: 0,
    army: 0,
  });
  it('is 20 points, zero before the first week, values / 10', () => {
    const v = graphSeries([week(125), week(39)], 'gold');
    expect(v).toHaveLength(20);
    expect(v.slice(0, 18)).toEqual(Array(18).fill(0));
    expect(v.slice(18)).toEqual([12, 3]);
  });
  it('shows the last 20 weeks only, negatives as 0', () => {
    const h = Array.from({ length: 25 }, (_, i) => week(i * 10));
    h[24] = week(-50);
    const v = graphSeries(h, 'gold');
    expect(v[0]).toBe(5);
    expect(v[18]).toBe(23);
    expect(v[19]).toBe(0);
  });
});
