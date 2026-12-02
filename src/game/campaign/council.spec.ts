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
  BUILD_INCOME,
  buildPrice,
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
/** Fagaras won, rich enough to build and with every building open; no random event unless a test wants one. */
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
  return {
    ...w,
    architecture: 4,
    res: { gold: 2000, material: 500, men: 100, food: 500 },
  };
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
    expect(s.res.gold).toBe(2000 - 50);
    expect(s.res.material).toBe(500 - 10);
    expect(cancelConstruction(s, FAGARAS).res).toMatchObject({
      gold: 2000,
      material: 500,
    });
    const before = countyBuildings(gd, s, FAGARAS).length;
    for (let i = 0; i < buildPrice(1, 0).weeks; i++) s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, FAGARAS)).toHaveLength(before + 1);
    expect(s.counties[FAGARAS].bonus?.gold).toBe(BUILD_INCOME[1].gold);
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
  it('upgrades strongholds and fortifications only, to a dearer architecture', () => {
    const tower = { county: 0, kind: 1, style: 0, x: 0, y: 0 };
    expect(upgradeStyle(gd, { ...tower, src: [26, 0, 28, 3] })).toBeUndefined();
    const fort = { county: 0, kind: 2, x: 0, y: 0, src: [0, 0, 11, 11] };
    expect(
      upgradeStyle(gd, { ...fort, style: 0 } as (typeof gd.buildings)[0])?.style
    ).toBe(1);
    // stronghold 1 (1500 gold): style 3 is later but cheaper, so 4 (1700)
    expect(
      upgradeStyle(gd, {
        ...fort,
        kind: 3,
        style: 1,
      } as (typeof gd.buildings)[0])?.style
    ).toBe(4);
    expect(
      upgradeStyle(gd, {
        ...fort,
        kind: 3,
        style: 5,
      } as (typeof gd.buildings)[0])
    ).toBeUndefined();
  });
  it('upgrades our own fortification for 1.25 times the price difference', () => {
    let s = started();
    const own = countyBuildings(gd, s, FAGARAS).length;
    const counties = [...s.counties];
    counties[FAGARAS] = {
      ...counties[FAGARAS],
      built: [
        {
          county: FAGARAS,
          kind: 2,
          style: 0,
          x: 10,
          y: 10,
          src: gd.styles.find((t) => t.kind === 2 && t.style === 0)!.src,
        },
      ],
    };
    s = { ...s, counties };
    const order = {
      kind: 2,
      style: 1,
      x: 10,
      y: 10,
      mode: 'upgrade',
      target: own,
    } as const;
    expect(constructionCost(gd, s, FAGARAS, order)).toEqual({
      gold: 312, // (500 - 250) * 1.25
      material: 62,
      weeks: 2,
    });
    // only to the next architecture up
    expect(
      constructionCost(gd, s, FAGARAS, { ...order, style: 2 })
    ).toBeUndefined();
    s = startConstruction(gd, s, FAGARAS, order);
    expect(s.res.gold).toBe(2000 - 312);
    for (let i = 0; i < 2; i++) s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].built?.[0].style).toBe(1);
  });
  it('repairs damage for 1.1 times the damaged share of the price', () => {
    let s = started();
    const counties = [...s.counties];
    // Fagaras: building 0 is a fortification (style 0), building 2 a tower
    counties[FAGARAS] = { ...counties[FAGARAS], damage: { 0: 1, 2: 2 } };
    s = { ...s, counties };
    const order = {
      kind: 2,
      style: 0,
      x: 0,
      y: 0,
      mode: 'repair',
      target: 0,
    } as const;
    expect(constructionCost(gd, s, FAGARAS, order)).toEqual({
      gold: 137,
      material: 27,
      weeks: 4,
    });
    expect(
      constructionCost(gd, s, FAGARAS, {
        ...order,
        kind: 1,
        style: 1,
        target: 2,
      })
    ).toEqual({ gold: 55, material: 11, weeks: 4 });
    // nothing to repair on an intact building
    expect(
      constructionCost(gd, s, FAGARAS, { ...order, target: 1 })
    ).toBeUndefined();
    s = startConstruction(gd, s, FAGARAS, order);
    expect(s.res).toMatchObject({ gold: 2000 - 137, material: 500 - 27 });
    for (let i = 0; i < 4; i++) s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].damage?.[0]).toBeUndefined();
  });
  it('builds only what the architecture level allows', () => {
    const tower = {
      kind: 1,
      style: 0,
      x: 10,
      y: 10,
      mode: 'build',
    } as const;
    const s = started();
    expect(
      constructionCost(gd, { ...s, architecture: 1 }, FAGARAS, tower)
    ).toBeUndefined();
    expect(
      startConstruction(gd, { ...s, architecture: 1 }, FAGARAS, tower).res.gold
    ).toBe(2000);
    expect(
      constructionCost(gd, { ...s, architecture: 2 }, FAGARAS, tower)?.gold
    ).toBe(50);
    // fortification styles 3..5 have no button
    expect(
      constructionCost(gd, s, FAGARAS, { ...tower, kind: 2, style: 3 })
    ).toBeUndefined();
    // the dearer bridge tiers open at architecture 2
    const bridge = { ...tower, kind: 0, style: 11 } as const;
    expect(
      constructionCost(gd, { ...s, architecture: 1 }, FAGARAS, bridge)
    ).toBeUndefined();
    expect(
      constructionCost(gd, { ...s, architecture: 2 }, FAGARAS, bridge)?.gold
    ).toBe(20);
  });
  it('can only be cancelled before the first week is over', () => {
    let s = started();
    s = startConstruction(gd, s, FAGARAS, {
      kind: 1,
      style: 0,
      x: 10,
      y: 10,
      mode: 'build',
    });
    s = endWeek(gd, s, quiet);
    const gold = s.res.gold;
    const after = cancelConstruction(s, FAGARAS);
    expect(after).toBe(s);
    expect(after.res.gold).toBe(gold);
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
    for (let i = 0; i < 4; i++) {
      // the first draw of each week is the spies'
      let first = true;
      s = endWeek(gd, s, () => (first ? ((first = false), 0.2) : 0.99));
    }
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
