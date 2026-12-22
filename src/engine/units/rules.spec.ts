import { describe, expect, it } from 'vitest';

import { testUnit, testUnitRules } from '~/test/unit-fixtures';

import {
  footprintCells,
  footprintCentre,
  isElevated,
  reach,
  shotBlocked,
  wallBetween,
} from './rules';

const at = (cx: number, cy: number, range: number) =>
  testUnit(0, cx * 20 + 10, cy * 20 + 10, { range });

describe('unit rules', () => {
  it('gives a shooter on elevated ground the bonus reach, not a melee unit', () => {
    const rules = testUnitRules({
      terrain: { elevated: (x) => x === 5, wall: () => false },
    });
    const below = at(20, 5, 0);
    expect(isElevated(at(5, 5, 8), rules)).toBe(true);
    expect(reach(at(5, 5, 8), rules, below)).toBe((8 + 4) * 20);
    expect(reach(at(6, 5, 8), rules, below)).toBe(8 * 20);
    expect(reach(at(5, 5, 0), rules, below)).toBe(
      reach(at(6, 5, 0), rules, below)
    );
  });

  it('gives no bonus reach against a target that is up high too', () => {
    const rules = testUnitRules({
      terrain: { elevated: (x) => x === 5, wall: () => false },
    });
    expect(reach(at(5, 5, 8), rules, at(5, 15, 0))).toBe(8 * 20);
  });

  it('finds a wall on the line of fire', () => {
    const rules = testUnitRules({
      terrain: { elevated: () => false, wall: (x, y) => x === 10 && y === 10 },
    });
    expect(
      wallBetween({ x: 5 * 20, y: 5 * 20 }, { x: 15 * 20, y: 15 * 20 }, rules)
    ).toBe(true);
    expect(
      wallBetween({ x: 5 * 20, y: 6 * 20 }, { x: 15 * 20, y: 6 * 20 }, rules)
    ).toBe(false);
  });

  it('stops a shot at a cell on the way, from the shooter’s own cell up to the target’s', () => {
    const stops = new Set(['7,7']);
    const rules = testUnitRules({
      terrain: {
        elevated: () => false,
        wall: () => false,
        stopsShot: (x, y) => stops.has(`${x},${y}`),
      },
    });
    const shooter = at(5, 5, 8);
    // Diagonally first: (5,5) (6,6) (7,7) (8,7) ... (11,7).
    expect(shotBlocked(shooter, rules, at(12, 7, 0))).toBe(true);
    // A straight line along y = 5 never reaches (7,7).
    expect(shotBlocked(shooter, rules, at(12, 5, 0))).toBe(false);
    // The target's own cell is not tested, the shooter's is.
    expect(shotBlocked(shooter, rules, at(7, 7, 0))).toBe(false);
    expect(shotBlocked(at(7, 7, 8), rules, at(12, 7, 0))).toBe(true);
    // A melee unit has no shot to stop.
    expect(shotBlocked(at(5, 5, 0), rules, at(12, 7, 0))).toBe(false);
    // Terrain that stops no shots.
    expect(shotBlocked(shooter, testUnitRules(), at(12, 7, 0))).toBe(false);
  });

  it('lists the cells a unit covers', () => {
    const rules = testUnitRules();
    const small = testUnit(0, 0, 0);
    const large = testUnit(0, 0, 0);
    large.unit!.type = 3;
    expect(footprintCells(rules, small, { x: 4, y: 7 })).toEqual([
      { x: 4, y: 7 },
    ]);
    expect(footprintCells(rules, large, { x: 4, y: 7 })).toEqual([
      { x: 4, y: 7 },
      { x: 5, y: 7 },
      { x: 4, y: 8 },
      { x: 5, y: 8 },
    ]);
  });

  it('finds the middle of the cells a unit covers', () => {
    const rules = testUnitRules();
    const small = testUnit(0, 90, 150);
    const large = testUnit(0, 90, 150);
    large.unit!.type = 3;
    expect(footprintCentre(rules, small)).toEqual({ x: 90, y: 150 });
    // Cells (4, 7) to (5, 8): their shared corner.
    expect(footprintCentre(rules, large)).toEqual({ x: 100, y: 160 });
  });
});
