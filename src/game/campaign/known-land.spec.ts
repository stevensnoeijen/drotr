import { describe, expect, it } from 'vitest';

import { Fog, FogGrid } from '~/engine/grid/fog';

import type { GameData } from '../data/gamedata';
import { TILE_GRID } from '../formats/map';
import { readSave, writeSave } from './save';
import {
  ALL_KNOWN,
  battleFog,
  enemiesOnKnownLand,
  knownAfter,
  withKnownLand,
} from './known-land';
import { weeklySpies } from './spies';
import {
  applyBattle,
  type CountyState,
  type GameState,
  type PendingBattle,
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
const grid = (encoded: string | undefined) => {
  const g = new FogGrid(TILE_GRID);
  if (encoded) g.loadRuns(encoded);
  return g;
};
/** Some land one battle explored: a disc around (20, 30). */
const explored = (() => {
  const g = new FogGrid(TILE_GRID);
  g.reveal(20, 30, 5);
  return knownAfter(g);
})();
const state = (
  owners: CountyState['owner'][],
  b: Partial<PendingBattle>,
  fog: (string | undefined)[] = []
) =>
  ({
    version: 1,
    counties: owners.map((owner, i) => ({
      owner,
      army: { 0: 5 },
      training: {},
      fog: fog[i],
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

describe('a county as known land', () => {
  it('is every tile of the battle grid known', () => {
    const g = grid(ALL_KNOWN);
    expect(g.cells.length).toBe(TILE_GRID * TILE_GRID);
    expect([...g.cells].every((c) => c === Fog.Known)).toBe(true);
  });
});

describe('what a battle leaves known', () => {
  it('is the land in sight and the land known, both as known land', () => {
    const fog = new FogGrid(TILE_GRID);
    fog.reveal(10, 10, 2);
    fog.fadeSight();
    fog.reveal(50, 60, 3);
    const g = grid(knownAfter(fog));
    expect(g.at(10, 10)).toBe(Fog.Known);
    expect(g.at(50, 60)).toBe(Fog.Known);
    expect(g.at(100, 100)).toBe(Fog.Unexplored);
    expect([...g.cells]).not.toContain(Fog.Seen);
  });

  it('leaves the battle fog itself as it is', () => {
    const fog = new FogGrid(TILE_GRID);
    fog.reveal(10, 10, 2);
    knownAfter(fog);
    expect(fog.at(10, 10)).toBe(Fog.Seen);
  });
});

describe('the fog a battle starts with', () => {
  it('is what the county kept from earlier battles', () => {
    const g = battleFog(explored, false);
    expect(g.at(20, 30)).toBe(Fog.Known);
    expect(g.at(100, 100)).toBe(Fog.Unexplored);
  });

  it('is all unexplored in a county that kept none', () => {
    expect([...battleFog(undefined, false).cells]).not.toContain(Fog.Known);
  });

  it('is all known land in a county of ours, whatever it kept', () => {
    for (const kept of [undefined, explored])
      expect(
        [...battleFog(kept, true).cells].every((c) => c === Fog.Known)
      ).toBe(true);
  });
});

describe('a battle kept in the campaign', () => {
  it('keeps the land a failed attack explored, for the next battle there', () => {
    const s = state(['player', 'player', 'sultan', 'player'], attack);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'defender',
      {},
      { 0: 3 },
      {
        fog: explored,
      }
    );
    expect(r.counties[2].fog).toBe(explored);
  });

  it('makes a county we win all known land', () => {
    const s = state(['player', 'player', 'sultan', 'player'], attack);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'attacker',
      { 0: 3 },
      {},
      {
        fog: explored,
      }
    );
    expect(r.counties[2].fog).toBe(ALL_KNOWN);
  });

  it('keeps the known land of a county of ours the Sultan takes', () => {
    const s = state(['player', 'player', 'player', 'player'], defence, [
      undefined,
      undefined,
      ALL_KNOWN,
    ]);
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'attacker',
      { 0: 3 },
      {},
      {
        fog: ALL_KNOWN,
      }
    );
    expect(r.counties[2]).toMatchObject({ owner: 'sultan', fog: ALL_KNOWN });
  });

  it('keeps what the county had when the battle was fought without a field (auto)', () => {
    const s = state(['player', 'player', 'sultan', 'player'], attack, [
      undefined,
      undefined,
      explored,
    ]);
    const r = applyBattle(gd, s, s.battles[0], 'defender', {}, { 0: 3 });
    expect(r.counties[2].fog).toBe(explored);
  });

  it('forgets every county the game is lost with', () => {
    // Our only army falls in the attack and we hold nothing else.
    const s = state(['sultan', 'sultan', 'sultan', 'sultan'], attack, [
      explored,
      ALL_KNOWN,
      explored,
    ]);
    s.counties.forEach((c) => (c.army = {}));
    const r = applyBattle(
      gd,
      s,
      s.battles[0],
      'defender',
      {},
      { 0: 3 },
      {
        fog: explored,
      }
    );
    expect(r.outcome).toBe('lost');
    expect(r.counties.map((c) => c.fog)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("the spies' map report", () => {
  it('makes the county all known land', () => {
    const counties: CountyState[] = state(['sultan'], {}).counties;
    counties[0].spies = 3;
    counties[0].intel = { resources: true, army: true, buildings: true };
    counties[0].fog = explored;
    weeklySpies(gd, counties, () => 0.99); // no catch, every d6 a six
    expect(counties[0].intel.map).toBe(true);
    expect(counties[0].fog).toBe(ALL_KNOWN);
  });

  it('leaves the fog alone for the earlier reports', () => {
    const counties: CountyState[] = state(['sultan'], {}).counties;
    counties[0].spies = 3;
    counties[0].fog = explored;
    weeklySpies(gd, counties, () => 0.99);
    expect(counties[0].intel).toEqual({ resources: true });
    expect(counties[0].fog).toBe(explored);
  });
});

describe('a save from before counties kept their fog', () => {
  it('makes the counties our spies have mapped known land, and nothing else', () => {
    const s = state(['sultan', 'sultan', 'sultan'], {}, [
      undefined,
      undefined,
      explored,
    ]);
    s.counties[0].intel = {
      resources: true,
      army: true,
      buildings: true,
      map: true,
    };
    s.counties[1].intel = { resources: true };
    s.counties[2].intel = {
      resources: true,
      army: true,
      buildings: true,
      map: true,
    };
    const r = withKnownLand(s);
    expect(r.counties.map((c) => c.fog)).toEqual([
      ALL_KNOWN,
      undefined,
      explored,
    ]);
  });

  it('is read with that land known, and a new save keeps the fog as it is', () => {
    const storage = new Map<string, string>();
    const store = {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
    } as Storage;
    const s = state(['sultan', 'sultan'], {}, [undefined, explored]);
    s.counties[0].intel = {
      resources: true,
      army: true,
      buildings: true,
      map: true,
    };
    writeSave('1', 'old', s, store);
    expect(readSave('1', store)?.state.counties.map((c) => c.fog)).toEqual([
      ALL_KNOWN,
      explored,
    ]);
  });
});

describe('enemiesOnKnownLand (FUN_00454f20)', () => {
  it('always shows them in a county of ours', () => {
    expect(enemiesOnKnownLand(true, 0)).toBe(true);
  });

  it('shows them in another county from spy level 3 (the buildings report)', () => {
    expect(enemiesOnKnownLand(false, 2)).toBe(false);
    expect(enemiesOnKnownLand(false, 3)).toBe(true);
    expect(enemiesOnKnownLand(false, 4)).toBe(true);
  });
});
