import { describe, expect, it } from 'vitest';

import type { GameData } from '../data/gamedata';
import { readSave, writeSave } from './save';
import {
  applyBattle,
  orderMove,
  type CountyState,
  type GameState,
  type PendingBattle,
  type UnitPosition,
} from './state';

// Counties 0..3, with 2 the battlefield: it borders 0, 1 and 3.
const gd = {
  counties: [[2], [2], [0, 1, 3], [2]].map((neighbours, id) => ({
    id,
    name: `County ${id}`,
    map: 'sibiu',
    neighbours,
  })),
} as unknown as GameData;
const state = (
  owners: CountyState['owner'][],
  b: Partial<PendingBattle>,
  positions: (UnitPosition[] | undefined)[] = []
) =>
  ({
    version: 1,
    counties: owners.map((owner, i) => ({
      owner,
      army: { 0: 5 },
      training: {},
      positions: positions[i],
    })),
    battles: [
      {
        county: 2,
        from: 3,
        attackers: { 0: 10 },
        defenders: { 0: 10 },
        ...b,
      } as PendingBattle,
    ],
    orders: [],
    log: [],
  }) as unknown as GameState;
const attack = { attacker: 'player', defender: 'sultan' } as const;
const defence = { attacker: 'sultan', defender: 'player' } as const;
/** Where a battle left our survivors. */
const stood: UnitPosition[] = [
  { kind: 0, x: 40, y: 50 },
  { kind: 1, x: 61, y: 52, hold: true },
  { kind: 3, x: 80, y: 90 },
];
const older: UnitPosition[] = [{ kind: 0, x: 10, y: 10 }];

describe("our troops' places after a battle", () => {
  it('are kept in a county we take, for the Sultan’s next attack on it', () => {
    const s = state(['player', 'player', 'sultan', 'player'], attack);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'attacker',
      { 0: 1, 1: 1, 3: 1 },
      {},
      { positions: stood }
    );
    expect(r.counties[2]).toMatchObject({ owner: 'player', positions: stood });
  });

  it('are kept in a county of ours we hold', () => {
    const s = state(['player', 'player', 'player', 'player'], defence, [
      undefined,
      undefined,
      older,
    ]);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'defender',
      {},
      { 0: 1, 1: 1, 3: 1 },
      { positions: stood }
    );
    expect(r.counties[2].positions).toEqual(stood);
  });

  it('are forgotten with a county of ours the Sultan takes', () => {
    const s = state(['player', 'player', 'player', 'player'], defence, [
      undefined,
      undefined,
      older,
    ]);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'attacker',
      { 0: 3 },
      {},
      { positions: stood }
    );
    expect(r.counties[2]).toMatchObject({ owner: 'sultan' });
    expect(r.counties[2].positions).toBeUndefined();
  });

  it('are not kept in an enemy county our attack failed on, nor where the army falls back to', () => {
    const s = state(['player', 'player', 'sultan', 'player'], attack, [
      undefined,
      undefined,
      undefined,
      older,
    ]);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'defender',
      { 0: 2 },
      { 0: 3 },
      { positions: stood }
    );
    expect(r.counties[2].positions).toBeUndefined();
    // The army falls back to county 3 it came from: its own places there stay, the newcomers have none.
    expect(r.counties[3]).toMatchObject({ army: { 0: 7 }, positions: older });
  });

  it('stay as they were after a battle of ours resolved without a field (auto)', () => {
    const s = state(['player', 'player', 'player', 'player'], defence, [
      undefined,
      undefined,
      older,
    ]);
    const r = applyBattle(gd, s, s.battles[0], 'defender', {}, { 0: 4 });
    expect(r.counties[2].positions).toEqual(older);
  });

  it('are none in a county taken without a field (auto): the next battle places the army anew', () => {
    const s = state(['player', 'player', 'sultan', 'player'], attack);
    const r = applyBattle(gd, s, s.battles[0], 'attacker', { 0: 4 }, {});
    expect(r.counties[2].owner).toBe('player');
    expect(r.counties[2].positions).toBeUndefined();
  });

  it('stay with the county when some of its troops move away', () => {
    const s = state(['player', 'player', 'player', 'player'], {}, [
      undefined,
      undefined,
      stood,
    ]);
    const r = orderMove(gd, s, 2, 0, { 0: 2 });
    expect(r.counties[2].positions).toEqual(stood);
    expect(r.counties[0].positions).toBeUndefined();
  });
});

describe('saves', () => {
  const memory = () => {
    const storage = new Map<string, string>();
    return {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
    } as Storage;
  };

  it("keep our troops' places", () => {
    const store = memory();
    const s = state(['player', 'player'], {}, [stood]);
    writeSave('1', 'kept', s, store);
    expect(readSave('1', store)?.state.counties[0].positions).toEqual(stood);
  });

  it('from before the places were kept load with none, so the next battle places the army anew', () => {
    const store = memory();
    const s = state(['player', 'player'], {});
    s.counties.forEach((c) => delete c.positions);
    writeSave('1', 'old', s, store);
    const read = readSave('1', store)!.state;
    expect(read.counties.map((c) => c.positions)).toEqual([
      undefined,
      undefined,
    ]);
  });
});
