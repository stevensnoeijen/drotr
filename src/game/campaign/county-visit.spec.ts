import { describe, expect, it } from 'vitest';

import {
  endVisit,
  inBattle,
  startVisit,
  type CountyState,
  type GameState,
  type PendingBattle,
} from './state';

const county = (over: Partial<CountyState> = {}): CountyState => ({
  owner: 'player',
  army: { 0: 5, 1: 3 },
  training: {},
  ...over,
});
const game = (over: Partial<GameState> = {}): GameState => ({
  version: 1,
  week: 3,
  year: 1462,
  res: { gold: 0, material: 0, men: 0, food: 0 },
  sultan: { gold: 0, material: 0, men: 0, food: 0 },
  armament: 1,
  architecture: 1,
  counties: [county(), county({ owner: 'sultan' })],
  orders: [],
  battles: [],
  log: ['earlier'],
  ...over,
});
const battle = { county: 0 } as PendingBattle;

describe('visiting a county', () => {
  it('starts only in a county of ours, with nothing pending', () => {
    const s = game();
    expect(startVisit(s, 0).visit).toBe(0);
    expect(inBattle(startVisit(s, 0))).toBe(true);
    expect(startVisit(s, 1)).toBe(s);
    const pending = game({ battles: [battle] });
    expect(startVisit(pending, 0)).toBe(pending);
    const over = game({ outcome: 'lost' });
    expect(startVisit(over, 0)).toBe(over);
    const visiting = game({ visit: 0 });
    expect(startVisit(visiting, 0)).toBe(visiting);
  });

  it('keeps where the troops stand, their records, the damage and the spies, without a word', () => {
    const s = game({
      visit: 0,
      counties: [
        county({
          army: { 0: 5, 1: 3, 8: 2 },
          damage: { 0: { total: 10, tiles: [] } },
          positions: [{ kind: 0, x: 1, y: 1 }],
          fog: 'kept',
        }),
        county({ owner: 'sultan' }),
      ],
      battleSnapshot: { county: 0 } as GameState['battleSnapshot'],
    });
    const positions = [
      { kind: 0 as const, x: 40, y: 50, mind: 'berserk' as const },
      { kind: 1 as const, x: 42, y: 50 },
    ];
    const r = endVisit(
      s,
      { 0: 4, 1: 3 },
      {
        conditions: { defender: { 0: [{ hp: 0.5, blows: 3 }] } },
        damage: { 1: { total: 20, tiles: [[1, 2, 30]] } },
        positions,
      }
    );
    expect(r.visit).toBeUndefined();
    expect(r.battleSnapshot).toBeUndefined();
    expect(r.counties[0]).toEqual({
      owner: 'player',
      army: { 0: 4, 1: 3, 8: 2 },
      training: {},
      damage: {
        0: { total: 10, tiles: [] },
        1: { total: 20, tiles: [[1, 2, 30]] },
      },
      conditions: { 0: [{ hp: 0.5, blows: 3 }] },
      positions,
      fog: 'kept',
    });
    expect(r.log).toEqual(['earlier']);
    expect(r.messages).toBeUndefined();
  });

  it('does not end the game with no unit of ours left', () => {
    const r = endVisit(
      game({ visit: 0, counties: [county(), county({ owner: 'sultan' })] }),
      {},
      { positions: [] }
    );
    expect(r.counties[0].army).toEqual({});
    expect(r.outcome).toBeUndefined();
    expect(inBattle(r)).toBe(false);
  });
});
