import { describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';

import type { GameData } from '../data/gamedata';
import {
  applyBattle,
  endWeek,
  newGame,
  orderMove,
  type Army,
  type GameState,
  type Resources,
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
import { EVENTS, weeklyEvents } from './events';
import { targetLevel, weeklySpies } from './spies';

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
        i === FAGARAS ? { ...c, army: { ...c.army, 8: 3 } } : c
      ),
    };
    s = orderMove(gd, s, FAGARAS, SIBIU, { 8: 3 });
    s = endWeek(gd, s, quiet);
    expect(s.counties[SIBIU].spies).toBe(3);
    expect(s.battles.some((b) => b.county === SIBIU)).toBe(false);
    // three spies with every d6 a six reach level 4, one step a week
    for (let i = 0; i < 4; i++) s = endWeek(gd, s, quiet);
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
          { gd, counties, res: { ...s.res }, rand: () => 0.5 },
          c
        );
        if (m) {
          expect(m.title).toMatch(/!/);
          expect(m.lines.length).toBeGreaterThan(0);
        }
      }
  });
  it('rolls every county on its own at 2 in 5000 per event', () => {
    let r = 1;
    const rand = () => {
      r = (r * 16807) % 2147483647;
      return r / 2147483647;
    };
    let fired = 0;
    const weeks = 2000;
    for (let i = 0; i < weeks; i++) {
      const s = started();
      fired += weeklyEvents({
        gd,
        counties: s.counties.map((c) => ({ ...c, army: { ...c.army } })),
        res: { ...s.res },
        rand,
      }).length;
    }
    // one county of ours and 11 events: well under one event a week
    expect(fired).toBeGreaterThan(0);
    expect(fired / weeks).toBeLessThan(0.1);
  });
  it('does nothing when no roll is below the threshold', () => {
    const s = started();
    const res = { ...s.res };
    expect(
      weeklyEvents({ gd, counties: s.counties, res, rand: quiet })
    ).toEqual([]);
    expect(res).toEqual(s.res);
  });
  it('applies the EXE effects when every roll is the lowest', () => {
    const s = started();
    const counties = s.counties.map((c) => ({
      ...c,
      army: { 0: 50, 3: 2 } as Army,
      bonus: {} as Partial<Resources>,
    }));
    counties[FAGARAS].owner = 'player';
    const w = { gd, counties, res: { ...s.res }, rand: () => 0 };
    const [fire] = EVENTS;
    // grain: a first draw of 0 is rolled again, so one sack goes
    expect(fire.run(w, FAGARAS)?.lines).toContain(
      'We have lost 1 sacks of our'
    );
    expect(w.res.food).toBe(s.res.food - 1);
    // treasure is 56 + rand(500), cannons 2 + rand(7)
    const gold = w.res.gold;
    EVENTS[6].run(w, FAGARAS);
    expect(w.res.gold).toBe(gold + 56);
    EVENTS[7].run(w, FAGARAS);
    expect(w.res.food).toBe(s.res.food - 1 + 51);
    EVENTS[8].run(w, FAGARAS);
    expect(counties[FAGARAS].army[7]).toBe(2);
    EVENTS[9].run(w, FAGARAS);
    expect(counties[FAGARAS].army[6]).toBe(2);
    // knights duel and fall
    EVENTS[4].run(w, FAGARAS);
    expect(counties[FAGARAS].army[3]).toBeUndefined();
    // the first unit's type pays for disease and wells
    EVENTS[1].run(w, FAGARAS);
    expect(counties[FAGARAS].army[0]).toBe(49);
  });
  it('loses a week of the county material income and raises it by a tenth', () => {
    const s = started();
    const counties = s.counties.map((c) => ({
      ...c,
      bonus: {} as Partial<Resources>,
    }));
    const inc = gd.counties[FAGARAS].income.material;
    const w = {
      gd,
      counties,
      res: { ...s.res, material: 10000 },
      rand: () => 0,
    };
    EVENTS[3].run(w, FAGARAS);
    expect(w.res.material).toBe(10000 - inc);
    EVENTS[10].run(w, FAGARAS);
    expect(counties[FAGARAS].bonus?.material).toBe(Math.trunc(inc * 1.1) - inc);
  });
  it('kills our spies in a Turkish county and wipes their intel', () => {
    const s = started();
    const counties = s.counties.map((c) => ({ ...c }));
    counties[SIBIU] = {
      ...counties[SIBIU],
      owner: 'sultan',
      spies: 3,
      intel: { resources: true, army: true },
    };
    const msgs = weeklyEvents({
      gd,
      counties,
      res: { ...s.res },
      rand: () => 0,
    });
    expect(
      msgs.some((m) => m.lines.includes("Now they're all decapitated,"))
    ).toBe(true);
    expect(counties[SIBIU].spies).toBe(0);
    expect(counties[SIBIU].intel).toBeUndefined();
  });
});

withCd('spy reports', () => {
  it('maps the spy score to the intel level', () => {
    expect([5, 6, 8, 9, 11, 12, 14, 15, 18].map(targetLevel)).toEqual([
      0, 1, 1, 2, 2, 3, 3, 4, 4,
    ]);
  });
  const post = (spies: number, intel?: Record<string, boolean>) => {
    const s = started();
    const counties = s.counties.map((c) => ({ ...c }));
    counties[SIBIU] = { ...counties[SIBIU], owner: 'sultan', spies, intel };
    return counties;
  };
  it('raises the level one step a week, a single spy never passing the first report', () => {
    const counties = post(1);
    const max = () => 0.99; // no catch, every d6 a six
    for (let week = 0; week < 3; week++) weeklySpies(gd, counties, max);
    expect(counties[SIBIU].intel).toEqual({ resources: true });
  });
  it('catches a spy as a message only, 5% each (2% researched)', () => {
    let counties = post(2);
    const caughtThenQuiet = [0.04, 0.99, 0.99, 0.99];
    let i = 0;
    const msgs = weeklySpies(gd, counties, () => caughtThenQuiet[i++]);
    expect(msgs.map((m) => m.title)).toContain('A spy was caught!');
    expect(counties[SIBIU].spies).toBe(2);
    counties = post(2);
    expect(
      weeklySpies(gd, counties, () => 0.04, true).map((m) => m.title)
    ).not.toContain('A spy was caught!');
  });
  it('adds 3 per spy once researched and reports in a fixed order', () => {
    const counties = post(2);
    const low = () => 0; // d6 = 1 each, but 3 per spy: 6 + 2 = 8 -> resources
    const msgs = weeklySpies(gd, counties, low, true);
    expect(counties[SIBIU].intel).toEqual({ resources: true });
    expect(msgs.at(-1)?.lines).toContain('us resource information!');
  });
});

withCd('veterans and wounds', () => {
  it('carry over from a battle and heal a tenth a week', () => {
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
    expect(s.counties[SIBIU].health).toBeCloseTo(0.6);
  });
});
