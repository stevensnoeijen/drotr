import { describe, expect, it } from 'vitest';

import type { GameData } from '../data/gamedata';
import { applyBattle, type GameState, type PendingBattle } from './state';

// Counties 0..4, with 2 the battlefield: it borders 0, 1 and 3.
const gd = {
  counties: [[2], [2], [0, 1, 3], [2], []].map((neighbours, id) => ({
    id,
    name: `County ${id}`,
    neighbours,
  })),
} as unknown as GameData;
type Owner = 'player' | 'sultan';
const state = (
  owners: Owner[],
  b: Partial<PendingBattle>,
  armies: Record<number, Record<number, number>> = {}
) => {
  const battle = {
    county: 2,
    from: 3,
    attackers: { 0: 10 },
    defenders: { 0: 10 },
    ...b,
  } as PendingBattle;
  return {
    counties: owners.map((owner, i) => ({
      owner,
      army: armies[i] ?? {},
      training: {},
    })),
    battles: [battle],
    orders: [],
    log: [],
  } as unknown as GameState;
};
const attack = { attacker: 'player', defender: 'sultan' } as const;
const defence = { attacker: 'sultan', defender: 'player' } as const;

describe('an army that left a battle', () => {
  it('falls back to the first neighbouring county we hold when it defended', () => {
    const s = state(
      ['sultan', 'player', 'player', 'player', 'player'],
      { ...defence, from: 0 },
      { 1: { 0: 4 } }
    );
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'attacker',
      { 0: 9 },
      { 0: 4 },
      {
        conditions: {
          attacker: { 0: [{ hp: 0.5 }] },
          defender: { 0: [{ blows: 20 }, { hp: 0.5 }] },
        },
      }
    );
    expect(r.counties[2]).toMatchObject({
      owner: 'sultan',
      army: { 0: 9 },
      conditions: { 0: [{ hp: 0.5 }] },
    });
    // it joins as fresh units (FUN_004463ad), next to those that were there
    expect(r.counties[1]).toMatchObject({ army: { 0: 8 } });
    expect(r.counties[1].conditions).toBeUndefined();
    expect(r.counties[3].army).toEqual({});
    expect(r.outcome).toBeUndefined();
  });

  it('goes back to where it came from when it attacked', () => {
    const s = state(['player', 'player', 'sultan', 'player', 'player'], attack);
    const r = applyBattle(gd, s, s.battles[0], 'defender', { 0: 6 }, { 0: 9 });
    expect(r.counties[3].army).toEqual({ 0: 6 });
    expect(r.counties[2]).toMatchObject({ owner: 'sultan', army: { 0: 9 } });
  });

  it('goes to another neighbour when the county it came from has been lost', () => {
    const s = state(['player', 'player', 'sultan', 'sultan', 'player'], attack);
    const r = applyBattle(gd, s, s.battles[0], 'defender', { 0: 6 }, { 0: 9 });
    expect(r.counties[0].army).toEqual({ 0: 6 });
    expect(r.counties[3].army).toEqual({});
  });
});

describe('a lost battle', () => {
  const owners: Owner[] = ['player', 'player', 'sultan', 'player', 'player'];

  it('ends the game when it took our last army, even with counties left', () => {
    const s = state(owners, attack);
    expect(
      applyBattle(gd, s, s.battles[0], 'defender', {}, { 0: 9 }).outcome
    ).toBe('lost');
  });

  it('does not while there are soldiers elsewhere or another battle to fight', () => {
    const s = state(owners, attack, { 4: { 1: 1 } });
    expect(
      applyBattle(gd, s, s.battles[0], 'defender', {}, { 0: 9 }).outcome
    ).toBeUndefined();
    const two = state(owners, attack);
    two.battles.push({ ...two.battles[0], county: 4, ...defence });
    expect(
      applyBattle(gd, two, two.battles[0], 'defender', {}, { 0: 9 }).outcome
    ).toBeUndefined();
  });
});
