import { describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';

import type { GameData } from '../data/gamedata';
import {
  applyBattle,
  endWeek,
  newGame,
  orderMove,
  type GameState,
} from './state';
import {
  BUILD_COST,
  canPlace,
  cancelConstruction,
  constructionCost,
  countyBuildings,
  startConstruction,
  upgradeStyle,
} from './construction';
import { EVENTS, weeklyEvent } from './events';

// The game data comes from the CD's DRACULA.EXE: without the CD these tests skip.
const gd = cdGameData() as GameData;
const withCd = describe.runIf(hasCdGameData());
const FAGARAS = 3,
  SIBIU = 9;
/** Fagaras won and rich enough to build; no random event unless a test wants one. */
const started = (): GameState => {
  const s = newGame(gd, () => 0.5);
  const w = applyBattle(
    gd,
    s,
    s.battles[0],
    'attacker',
    { 0: 10, 1: 10, 3: 1, 5: 2 },
    {}
  );
  return { ...w, res: { gold: 2000, material: 500, men: 100, food: 500 } };
};
const quiet = () => 0.99; // no event, no spy news, no Sultan move

withCd('constructions', () => {
  const open = () => false;
  it('pays at once, refunds on cancel and finishes after its weeks with more income', () => {
    let s = started();
    const tower = gd.styles.find((t) => t.kind === 1)!;
    s = startConstruction(gd, s, FAGARAS, {
      kind: 1,
      style: tower.style,
      x: 10,
      y: 10,
      mode: 'build',
    });
    expect(s.res.gold).toBe(2000 - BUILD_COST[1].gold);
    expect(cancelConstruction(s, FAGARAS).res.gold).toBe(2000);
    const before = countyBuildings(gd, s, FAGARAS).length;
    for (let i = 0; i < BUILD_COST[1].weeks; i++) s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, FAGARAS)).toHaveLength(before + 1);
    expect(s.counties[FAGARAS].bonus?.gold).toBe(BUILD_COST[1].income.gold);
    expect(s.messages?.some((m) => m.title === 'Building completed!')).toBe(
      true
    );
  });
  it('only places a building on free land inside the map, away from other buildings', () => {
    const s = started();
    const castle = gd.buildings.find(
      (b) => b.county === FAGARAS && b.kind === 2
    )!;
    expect(canPlace(gd, s, FAGARAS, 1, 0, 10, 10, open)).toBe(true);
    expect(
      canPlace(gd, s, FAGARAS, 1, 0, castle.x + 1, castle.y + 1, open)
    ).toBe(false);
    expect(canPlace(gd, s, FAGARAS, 1, 0, 126, 10, open)).toBe(false);
    expect(canPlace(gd, s, FAGARAS, 1, 0, 10, 10, () => true)).toBe(false);
  });
  it('upgrades strongholds and fortifications only, and repairs damage', () => {
    expect(
      upgradeStyle(gd, {
        county: 0,
        kind: 1,
        style: 0,
        x: 0,
        y: 0,
        src: [26, 0, 28, 3],
      })
    ).toBeUndefined();
    expect(
      upgradeStyle(gd, {
        county: 0,
        kind: 2,
        style: 0,
        x: 0,
        y: 0,
        src: [0, 0, 11, 11],
      })
    ).toBeDefined();
    let s = started();
    const counties = [...s.counties];
    counties[FAGARAS] = { ...counties[FAGARAS], damage: { 0: 1 } };
    s = { ...s, counties };
    s = startConstruction(gd, s, FAGARAS, {
      kind: 2,
      style: 0,
      x: 0,
      y: 0,
      mode: 'repair',
      target: 0,
    });
    for (let i = 0; i < constructionCost(2, 'repair').weeks; i++)
      s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].damage?.[0]).toBeUndefined();
  });
});

withCd('spies', () => {
  it('take up their post in an enemy county and report what they learn', () => {
    let s = started();
    s = {
      ...s,
      counties: s.counties.map((c, i) =>
        i === FAGARAS ? { ...c, army: { ...c.army, 8: 2 } } : c
      ),
    };
    s = orderMove(gd, s, FAGARAS, SIBIU, { 8: 2 });
    s = endWeek(gd, s, quiet);
    expect(s.counties[SIBIU].spies).toBe(2);
    expect(s.battles.some((b) => b.county === SIBIU)).toBe(false);
    let r = 0;
    const seq = () => [0.2, 0.99, 0.99, 0.99][r++ % 4]; // the first draw of each week is the spies'
    for (let i = 0; i < 4; i++) s = endWeek(gd, s, seq);
    expect(s.counties[SIBIU].intel).toEqual({
      resources: true,
      army: true,
      buildings: true,
      map: true,
    });
  });
});

withCd('events', () => {
  it('every event either applies or declines without throwing', () => {
    for (const e of EVENTS)
      for (let c = 0; c < 12; c++) {
        const s = started();
        const counties = s.counties.map((x) => ({
          ...x,
          army: { 0: 10, 1: 5, 3: 2, 6: 1, 7: 1 },
          owner: 'player' as const,
        }));
        const m = e.run(
          { gd, counties, res: { ...s.res }, battles: [], rand: () => 0.5 },
          c
        );
        if (m) {
          expect(m.title).toMatch(/!/);
          expect(m.lines.length).toBeGreaterThan(0);
        }
      }
  });
  it('fires about one week in three', () => {
    let n = 0,
      r = 1;
    const rand = () => {
      r = (r * 16807) % 2147483647;
      return r / 2147483647;
    };
    for (let i = 0; i < 300; i++) {
      const s = started();
      if (
        weeklyEvent({
          gd,
          counties: s.counties.map((c) => ({ ...c, army: { ...c.army } })),
          res: { ...s.res },
          battles: [],
          rand,
        })
      )
        n++;
    }
    expect(n).toBeGreaterThan(60);
    expect(n).toBeLessThan(140);
  });
});

withCd('veterans and wounds', () => {
  it('carry over from a battle and heal over the weeks', () => {
    let s = started();
    s = orderMove(gd, s, FAGARAS, SIBIU, { 0: 10 });
    s = endWeek(gd, s, quiet);
    const b = s.battles.find((x) => x.county === SIBIU)!;
    s = applyBattle(
      gd,
      s,
      b,
      'attacker',
      { 0: 8 },
      {},
      {
        veterans: { attacker: { 0: 3 }, defender: {} },
        health: { attacker: 0.5, defender: 1 },
      }
    );
    expect(s.counties[SIBIU].veterans).toEqual({ 0: 3 });
    expect(s.counties[SIBIU].health).toBe(0.5);
    s = endWeek(gd, s, quiet);
    expect(s.counties[SIBIU].health).toBeCloseTo(0.65);
  });
});
