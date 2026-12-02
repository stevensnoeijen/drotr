import { describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';

import type { GameData } from '../data/gamedata';
import { garrisonPoints } from './garrison';
import {
  composeAttack,
  shuffled,
  strength,
  sultanTurn,
  type SultanAi,
  type SultanWorld,
} from './sultan-ai';
import type { CountyState, PendingBattle } from './state';

// The game data comes from the CD's DRACULA.EXE: without the CD these tests skip.
const gd = cdGameData() as GameData;
const withCd = describe.runIf(hasCdGameData());
const FAGARAS = 3,
  BRASOV = 1,
  CUERTA = 2,
  SIBIU = 9;

describe('strength', () => {
  it('weighs swordsmen and crossbowmen 1, knights 3, catapults 4, cannons 5 and the rest 2', () => {
    expect(strength({ 0: 10, 1: 10, 3: 2, 5: 1, 6: 1, 7: 1, 8: 1 })).toBe(
      10 + 10 + 6 + 2 + 4 + 5 + 2
    );
  });
});

describe('attack forces', () => {
  const county = { 0: 40, 1: 40, 3: 6, 5: 2, 6: 2, 7: 2 };
  it('only leave a county that holds a juggernaut, catapult or cannon', () => {
    expect(composeAttack({ 0: 100, 1: 100, 3: 9 }, 30, () => 0.5)).toBeNull();
  });
  it('are drawn from the roll table until the size is spent, groups of five at a time', () => {
    // rolls 10 (swordsmen), 30 (crossbowmen), 60 (knight), 95 (catapult), then the same again
    const rolls = [0.1, 0.3, 0.6, 0.95];
    let i = 0;
    const sent = composeAttack(county, 17, () => rolls[i++ % 4])!;
    // 5 + 5 + 3 + 4 = 17
    expect(sent).toEqual({ 0: 5, 1: 5, 3: 1, 6: 1, 5: 1 });
  });
  it('never send more than the county holds', () => {
    const small = { 0: 5, 5: 1 };
    const sent = composeAttack(small, 40, () => 0.1)!;
    expect(sent).toEqual({ 0: 5, 5: 1 });
  });
  it('add a juggernaut when one is left', () => {
    expect(composeAttack({ 0: 20, 5: 3 }, 5, () => 0.1)).toEqual({
      0: 5,
      5: 1,
    });
  });
});

describe('shuffling', () => {
  it('is a permutation, picking from what is left like FUN_0043e71e', () => {
    expect(shuffled(4, () => 0)).toEqual([0, 1, 2, 3]);
    expect(shuffled(4, () => 0.99)).toEqual([3, 2, 1, 0]);
    expect([...shuffled(12, () => 0.4)].sort((a, b) => a - b)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
    ]);
  });
});

/** The Sultan holds everything but Fagaras; Brasov, Cuerta and Sibiu are strong, the rest empty. */
const world = (
  over: Partial<SultanWorld> = {},
  fagaras: CountyState['army'] = { 0: 3 }
): SultanWorld & { ai: SultanAi; battles: PendingBattle[] } => {
  const counties: CountyState[] = gd.counties.map((c) => ({
    owner: c.id === FAGARAS ? 'player' : 'sultan',
    army:
      c.id === FAGARAS
        ? { ...fagaras }
        : [BRASOV, CUERTA, SIBIU].includes(c.id)
          ? { 0: 60, 1: 60, 3: 5, 5: 3 }
          : {},
    training: {},
  }));
  return {
    gd,
    counties,
    battles: [],
    ai: { weeksSinceAttack: 100, cursor: 5 },
    week: 30,
    year: gd.startYear,
    rand: () => 0.5,
    log: [],
    ...over,
  };
};

withCd('the Sultan’s attacks', () => {
  it('march from a county of his on the county of ours it borders', () => {
    const w = world();
    sultanTurn(w);
    expect(w.battles.length).toBeGreaterThan(0);
    for (const b of w.battles) {
      expect(b).toMatchObject({
        county: FAGARAS,
        attacker: 'sultan',
        defender: 'player',
        defenders: { 0: 3 },
      });
      expect(gd.counties[FAGARAS].neighbours).toContain(b.from);
    }
    expect(w.log[0]).toContain('marches');
  });
  it('take the sent units out of the county, and reset his weeks without an attack', () => {
    const w = world();
    sultanTurn(w);
    const b = w.battles[0];
    expect(garrisonPoints(w.counties[b.from].army)).toBeLessThan(
      garrisonPoints({ 0: 60, 1: 60, 3: 5, 5: 3 })
    );
    // only one attack on a county at a time, and the counter ran on again after the reset
    expect(w.battles).toHaveLength(1);
    expect(w.ai.weeksSinceAttack).toBe(1);
  });
  it('send nothing in the first six weeks of the first year', () => {
    const w = world({ week: 6 });
    sultanTurn(w);
    expect(w.battles).toHaveLength(0);
    const later = world({ week: 7 });
    sultanTurn(later);
    expect(later.battles).toHaveLength(1);
  });
  it('are small before week 20 of the first year, capped at 40 after it and unlimited later', () => {
    const big = { 0: 600, 1: 600, 3: 600, 5: 3 };
    const counties = (w: ReturnType<typeof world>) => {
      w.counties[BRASOV].army = { ...big };
      w.counties[CUERTA].army = {};
      w.counties[SIBIU].army = {};
    };
    const sizeOf = (w: ReturnType<typeof world>) => {
      counties(w);
      sultanTurn(w);
      return garrisonPoints(w.battles[0].attackers);
    };
    // 15 points, then the juggernaut added on top
    expect(sizeOf(world({ week: 19 }))).toBeLessThanOrEqual(15 + 2 + 5);
    expect(sizeOf(world({ week: 20 }))).toBeGreaterThan(30);
    expect(sizeOf(world({ week: 20 }))).toBeLessThanOrEqual(40 + 2 + 5);
    expect(sizeOf(world({ week: 20, year: gd.startYear + 1 }))).toBeGreaterThan(
      100
    );
  });
  it('need an attack of more than 15 points', () => {
    const w = world({}, { 0: 3 });
    for (const j of [BRASOV, CUERTA, SIBIU])
      w.counties[j].army = { 0: 10, 5: 1 };
    sultanTurn(w); // 30% to 70% of 12 is under 15
    expect(w.battles).toHaveLength(0);
  });
  it('wait while a battle for the county is already pending', () => {
    const w = world();
    w.battles.push({
      county: FAGARAS,
      from: BRASOV,
      attacker: 'player',
      defender: 'sultan',
      attackers: {},
      defenders: {},
    });
    sultanTurn(w);
    expect(w.battles).toHaveLength(1);
  });
  it('are rare at first: a fresh Sultan rolls 5% and a high roll stays home', () => {
    const w = world({ ai: { weeksSinceAttack: 0, cursor: 5 } });
    sultanTurn(w);
    expect(w.battles).toHaveLength(0);
    expect(w.ai.weeksSinceAttack).toBe(1);
  });
  it('grow likelier each week without one (a percent a week)', () => {
    const attacks = (weeks: number) => {
      const w = world({
        ai: { weeksSinceAttack: weeks, cursor: 5 },
        rand: () => 0.5, // every roll is 50
      });
      sultanTurn(w);
      return w.battles.length > 0;
    };
    expect(attacks(40)).toBe(false); // 5p + 40 is at most 45
    expect(attacks(46)).toBe(true);
  });
  it('are sure one week in five when he ignores the odds', () => {
    // the first roll (the reckless one) is 0 and all later ones 99: p = 1, chance max(5, 5 + 0) = 5
    const first = world({ ai: { weeksSinceAttack: 0, cursor: 5 } });
    let n = 0;
    first.rand = () => (n++ === 0 ? 0 : 0.01);
    sultanTurn(first);
    expect(first.battles.length).toBeGreaterThan(0);
  });
  it('weigh the odds: a stronger target of ours lowers p, never below the 5% floor', () => {
    const w = world({ ai: { weeksSinceAttack: 0, cursor: 5 } }, { 0: 5000 });
    let n = 0;
    // rolls of 4 pass the 5% floor even though p is tiny
    w.rand = () => (n++ === 0 ? 0.99 : 0.04);
    sultanTurn(w);
    expect(w.battles.length).toBeGreaterThan(0);
    const w2 = world({ ai: { weeksSinceAttack: 0, cursor: 5 } }, { 0: 5000 });
    let m = 0;
    w2.rand = () => (m++ === 0 ? 0.99 : 0.06);
    sultanTurn(w2);
    expect(w2.battles).toHaveLength(0);
  });
  it('never attack a county that is not ours, or attack from one that borders none of ours', () => {
    const w = world();
    w.counties[FAGARAS].owner = 'boyar';
    sultanTurn(w);
    expect(w.battles).toHaveLength(0);
    const far = world();
    far.counties[0].army = { 0: 500, 5: 3 };
    sultanTurn(far);
    expect(far.battles.every((b) => b.from !== 0)).toBe(true);
  });
  it('need a county with a juggernaut, catapult or cannon to attack from', () => {
    const w = world();
    for (const j of [BRASOV, CUERTA, SIBIU])
      w.counties[j].army = { 0: 200, 1: 200 };
    sultanTurn(w);
    expect(w.battles).toHaveLength(0);
  });
});

withCd('the Sultan’s reinforcements', () => {
  it('start in week 4 and top one county a week up by a quarter of the gap to its target', () => {
    const w = world({ week: 4, ai: { weeksSinceAttack: 0, cursor: BRASOV } });
    // rolls stay high so nothing attacks
    w.rand = () => 0.99;
    const before = garrisonPoints(w.counties[BRASOV].army);
    const target = gd.sultan.garrisonTarget[BRASOV];
    expect(before).toBeGreaterThan(target); // 190 vs 130: he trims an oversized garrison too
    sultanTurn(w);
    const after = garrisonPoints(w.counties[BRASOV].army);
    const want = before + Math.trunc((target - before) * 0.25 + 1);
    expect(after).toBeLessThanOrEqual(want + 5);
    expect(after).toBeGreaterThan(want - 40);
    expect(w.ai.cursor).toBe(BRASOV + 1);
  });
  it('wait until week 4 of the first year', () => {
    const w = world({ week: 3, ai: { weeksSinceAttack: 0, cursor: BRASOV } });
    w.rand = () => 0.99;
    sultanTurn(w);
    expect(w.counties[BRASOV].army).toEqual({ 0: 60, 1: 60, 3: 5, 5: 3 });
    expect(w.ai.cursor).toBe(BRASOV);
    const later = world({
      week: 1,
      year: gd.startYear + 1,
      ai: { weeksSinceAttack: 0, cursor: BRASOV },
    });
    later.rand = () => 0.99;
    sultanTurn(later);
    expect(later.ai.cursor).toBe(BRASOV + 1);
  });
  it('leave counties that border none of ours, and ones that are ours, alone', () => {
    const w = world({ week: 4, ai: { weeksSinceAttack: 0, cursor: 0 } });
    w.rand = () => 0.99;
    w.counties[0].army = { 0: 7 };
    sultanTurn(w);
    expect(w.counties[0].army).toEqual({ 0: 7 });
    const mine = world({
      week: 4,
      ai: { weeksSinceAttack: 0, cursor: FAGARAS },
    });
    mine.rand = () => 0.99;
    sultanTurn(mine);
    expect(mine.counties[FAGARAS].army).toEqual({ 0: 3 });
  });
  it('wrap round after the last county', () => {
    const w = world({ week: 4, ai: { weeksSinceAttack: 0, cursor: 11 } });
    w.rand = () => 0.99;
    sultanTurn(w);
    expect(w.ai.cursor).toBe(0);
  });
});
