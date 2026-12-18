import { describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';

import type { GameData } from '../data/gamedata';
import {
  applyBattle,
  countyIncome,
  endWeek,
  newGame,
  orderMove,
  type Army,
  type GameState,
  type Resources,
} from './state';
import {
  buildPrice,
  architectures,
  cancelConstruction,
  constructionCost,
  countyBuildings,
  startConstruction,
  freeSites,
  upgradeSite,
} from './construction';
import { EVENTS, weeklyEvents } from './events';
import { loseCaughtSpy, targetLevel, weeklySpies } from './spies';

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
  const completed = (s: GameState) =>
    (s.messages ?? []).filter((m) => m.title === 'Building completed!');
  it('pays at once, refunds on cancel and finishes after its weeks', () => {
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
    const income = countyIncome(gd, s, FAGARAS);
    // a tower takes 4 weeks: still under way after the third end of week, standing after the fourth
    for (let i = 1; i < buildPrice(1, 0).weeks; i++) s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].construction?.weeks).toBe(3);
    expect(countyBuildings(gd, s, FAGARAS)).toHaveLength(before);
    s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].construction).toBeUndefined();
    expect(countyBuildings(gd, s, FAGARAS)).toHaveLength(before + 1);
    // a tower sets no factor of its own and brings no message
    expect(countyIncome(gd, s, FAGARAS)).toEqual(income);
    expect(completed(s)).toEqual([]);
  });
  it("raises all four incomes of the county by a new castle's factor, rounded", () => {
    let s = started();
    const [site] = freeSites(gd, s, FAGARAS, 2, [1]);
    s = startConstruction(gd, s, FAGARAS, { ...site, kind: 2, mode: 'build' });
    const inc = countyIncome(gd, s, FAGARAS);
    for (let i = 0; i < buildPrice(2, 1).weeks; i++) s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, FAGARAS).at(-1)).toMatchObject({
      kind: 2,
      style: 1,
      x: site.x,
      y: site.y,
    });
    const round = (v: number) => Math.trunc(v * 1.07 + 0.5);
    expect(countyIncome(gd, s, FAGARAS)).toEqual({
      gold: round(inc.gold),
      material: round(inc.material),
      men: round(inc.men),
      food: round(inc.food),
    });
    expect(completed(s)).toHaveLength(1);
    expect(completed(s)[0].lines.join(' ')).toContain('fortification');
  });
  /** Ours and with work on a free site that finishes at the next end of week. */
  const finishing = (
    s: GameState,
    county: number,
    kind: 0 | 1 | 2 | 3,
    styles: number[]
  ): GameState => {
    const [site] = freeSites(gd, s, county, kind, styles);
    const { weeks } = buildPrice(kind, site.style);
    const counties = [...s.counties];
    counties[county] = {
      ...counties[county],
      owner: 'player',
      construction: {
        ...site,
        kind,
        mode: 'build',
        weeks: weeks - 1,
        total: weeks,
      },
    };
    return { ...s, counties };
  };
  const BRAILA = 0,
    PITESTI = 7;
  const BRIDGE = [0, 1, 2, 3, 4, 5, 6, 20, 21, 22, 23, 24, 25]; // the first price tier
  const times = (inc: Resources, f: number): Resources => ({
    gold: Math.trunc(inc.gold * f + 0.5),
    material: Math.trunc(inc.material * f + 0.5),
    men: Math.trunc(inc.men * f + 0.5),
    food: Math.trunc(inc.food * f + 0.5),
  });
  it('multiplies the income as it stands, events included', () => {
    let s = started();
    const counties = [...s.counties];
    counties[BRAILA] = { ...counties[BRAILA], bonus: { material: 7 } };
    s = finishing({ ...s, counties }, BRAILA, 2, [2]);
    const inc = countyIncome(gd, s, BRAILA);
    expect(inc.material).toBe(gd.counties[BRAILA].income.material + 7);
    s = endWeek(gd, s, quiet);
    expect(countyIncome(gd, s, BRAILA)).toEqual(times(inc, 1.1));
  });
  it("multiplies a later county's new bridge by the factor a castle left the same week", () => {
    // the EXE sets the factor to 1.0 once a week, before the counties, and Fagaras (3) comes before Sibiu (9)
    let s = finishing(started(), FAGARAS, 2, [0]);
    s = finishing(s, SIBIU, 0, BRIDGE);
    const fagaras = countyIncome(gd, s, FAGARAS),
      sibiu = countyIncome(gd, s, SIBIU);
    s = endWeek(gd, s, quiet);
    expect(countyIncome(gd, s, FAGARAS)).toEqual(times(fagaras, 1.05));
    expect(countyIncome(gd, s, SIBIU)).toEqual(times(sibiu, 1.05));
    // the bridge brings no message: only the fortification does
    expect(completed(s)).toHaveLength(1);
    // the next week starts again from 1.0
    const raised = countyIncome(gd, s, SIBIU);
    s = endWeek(gd, finishing(s, SIBIU, 0, BRIDGE), quiet);
    expect(countyIncome(gd, s, SIBIU)).toEqual(raised);
  });
  it("leaves an earlier county's new bridge alone when the castle comes later", () => {
    let s = finishing(started(), FAGARAS, 0, BRIDGE);
    s = finishing(s, PITESTI, 3, [0]);
    const fagaras = countyIncome(gd, s, FAGARAS),
      pitesti = countyIncome(gd, s, PITESTI);
    s = endWeek(gd, s, quiet);
    expect(countyIncome(gd, s, FAGARAS)).toEqual(fagaras);
    expect(countyIncome(gd, s, PITESTI)).toEqual(times(pitesti, 1.2));
    expect(completed(s).map((m) => m.lines.join(' '))).toEqual([
      expect.stringContaining('stronghold'),
    ]);
  });
  it('leaves the income alone and sends no message when an upgrade is finished', () => {
    let s = started();
    const site = upgradeSite(gd, countyBuildings(gd, s, FAGARAS)[0], 2, 1)!;
    s = startConstruction(gd, s, FAGARAS, {
      ...site,
      kind: 2,
      mode: 'upgrade',
      target: 0,
    });
    const inc = countyIncome(gd, s, FAGARAS);
    for (let i = 0; i < 2; i++) s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, FAGARAS)[0].style).toBe(1);
    expect(countyIncome(gd, s, FAGARAS)).toEqual(inc);
    expect(completed(s)).toEqual([]);
  });
  it('upgrades a damaged castle too, which clears its damage', () => {
    let s = started();
    const counties = [...s.counties];
    counties[FAGARAS] = {
      ...counties[FAGARAS],
      damage: { 0: { total: 7140, tiles: [[20, 25, -1]] } },
    };
    s = { ...s, counties };
    const site = upgradeSite(gd, countyBuildings(gd, s, FAGARAS)[0], 2, 1)!;
    const order = { ...site, kind: 2, mode: 'upgrade', target: 0 } as const;
    expect(constructionCost(gd, s, FAGARAS, order)).toEqual({
      gold: 312,
      material: 62,
      weeks: 2,
    });
    s = startConstruction(gd, s, FAGARAS, order);
    s = endWeek(gd, s, quiet);
    // still damaged while the work goes on
    expect(s.counties[FAGARAS].damage?.[0]?.total).toBe(7140);
    s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, FAGARAS)[0].style).toBe(1);
    expect(s.counties[FAGARAS].damage?.[0]).toBeUndefined();
  });
  it('offers the free sites of the selected architecture only', () => {
    const s = started();
    const [wood, stone, large] = architectures(gd, 0, 4);
    const at = (styles: number[]) =>
      freeSites(gd, s, FAGARAS, 0, styles).map((p) => [p.style, p.x, p.y]);
    // Fagaras starts with bridges at (25,53), (55,16), (33,31) and (54,104)
    expect(at(wood)).toEqual([
      [1, 49, 18],
      [22, 53, 98],
      [22, 28, 43],
    ]);
    expect(at(stone)).not.toEqual(at(wood));
    expect(at(large)).not.toEqual(at(stone));
    for (const styles of [wood, stone, large])
      for (const [, x, y] of at(styles))
        expect([
          [25, 53],
          [55, 16],
          [33, 31],
          [54, 104],
        ]).not.toContainEqual([x, y]);
  });
  it('takes a site number for every tower, and for both kinds of castle', () => {
    let s = started();
    const towers = freeSites(gd, s, FAGARAS, 1, [0, 1, 2]);
    expect(towers.length).toBeGreaterThan(0);
    const [site] = towers;
    s = startConstruction(gd, s, FAGARAS, { ...site, kind: 1, mode: 'build' });
    for (let i = 0; i < 4; i++) s = endWeek(gd, s, quiet);
    expect(freeSites(gd, s, FAGARAS, 1, [0, 1, 2])).not.toContainEqual(site);
    // the fortification at site 0 keeps a stronghold off it; Giurgiu's stronghold does the same for fortifications
    expect(freeSites(gd, s, FAGARAS, 2, [0])).toHaveLength(6);
    const GIURGIU = 4;
    const free = freeSites(gd, s, GIURGIU, 2, [0]);
    expect(free).not.toContainEqual({ style: 0, x: 18, y: 99 });
  });
  it('keeps new buildings off one from an older save that stands on no site', () => {
    const s = started();
    const [site] = freeSites(gd, s, FAGARAS, 1, [0]);
    const src = gd.styles.find((t) => t.kind === 1 && t.style === 0)!.src;
    const counties = [...s.counties];
    counties[FAGARAS] = {
      ...counties[FAGARAS],
      built: [
        {
          county: FAGARAS,
          kind: 1,
          style: 0,
          x: site.x + 1,
          y: site.y + 1,
          src,
        },
      ],
    };
    expect(
      freeSites(gd, { ...s, counties }, FAGARAS, 1, [0])
    ).not.toContainEqual(site);
  });
  it('numbers the architectures: bridges by price tier, one tower, 3 fortifications, 6 strongholds', () => {
    expect(architectures(gd, 0, 1)).toHaveLength(1);
    expect(architectures(gd, 0, 2)).toHaveLength(3);
    expect(architectures(gd, 1, 2)).toEqual([[0, 1, 2]]);
    expect(architectures(gd, 2, 3)).toEqual([[0], [1], [2]]);
    expect(architectures(gd, 3, 3)).toEqual([]);
    expect(architectures(gd, 3, 4)).toHaveLength(6);
  });
  it('upgrades castles only, to a later and dearer architecture the site has room for', () => {
    const find = (county: number, kind: number) =>
      gd.buildings.find((b) => b.county === county && b.kind === kind)!;
    expect(upgradeSite(gd, find(FAGARAS, 1), 1, 2)).toBeUndefined();
    const fort = find(FAGARAS, 2); // style 0 at (52,39), site 0
    expect(upgradeSite(gd, fort, 2, 0)).toBeUndefined();
    expect(upgradeSite(gd, fort, 2, 1)).toEqual({ style: 1, x: 51, y: 39 });
    // Fagaras has no room for a stronghold; Sibiu's only fits its first castle
    expect(upgradeSite(gd, fort, 3, 0)).toBeUndefined();
    expect(upgradeSite(gd, find(SIBIU, 2), 3, 0)).toEqual({
      style: 0,
      x: 101,
      y: 101,
    });
    // stronghold 1 (1500 gold): style 3 is later but cheaper
    const ostrov = { ...find(6, 3), style: 1, x: 37, y: 63 };
    expect(upgradeSite(gd, ostrov, 3, 3)).toBeUndefined();
    expect(upgradeSite(gd, ostrov, 3, 4)).toEqual({ style: 4, x: 33, y: 60 });
  });
  it('upgrades a castle that was there from the start, in its place in the list', () => {
    let s = started();
    const before = countyBuildings(gd, s, FAGARAS);
    const site = upgradeSite(gd, before[0], 2, 1)!;
    s = startConstruction(gd, s, FAGARAS, {
      ...site,
      kind: 2,
      mode: 'upgrade',
      target: 0,
    });
    for (let i = 0; i < 2; i++) s = endWeek(gd, s, quiet);
    const after = countyBuildings(gd, s, FAGARAS);
    expect(after).toHaveLength(before.length);
    expect(after[0]).toMatchObject({ kind: 2, style: 1, x: 51, y: 39 });
    expect(after[0].src).toEqual([0, 11, 15, 26]);
    expect(after.slice(1)).toEqual(before.slice(1));
  });
  it('rebuilds an upgraded castle after the last of its weeks, not before', () => {
    let s = started();
    s = {
      ...s,
      counties: s.counties.map((c, i) =>
        i === SIBIU ? { ...c, owner: 'player' as const } : c
      ),
    };
    const before = countyBuildings(gd, s, SIBIU);
    const target = before.findIndex((b) => b.kind === 2);
    const site = upgradeSite(gd, before[target], 3, 0)!;
    const order = { ...site, kind: 3, mode: 'upgrade', target } as const;
    // fortification 0 to stronghold 0: (1000 - 250, 250 - 50, 15 - 8) * 1.25
    expect(constructionCost(gd, s, SIBIU, order)).toEqual({
      gold: 937,
      material: 250,
      weeks: 8,
    });
    s = startConstruction(gd, s, SIBIU, order);
    expect(s.res).toMatchObject({ gold: 2000 - 937, material: 500 - 250 });
    for (let i = 0; i < 7; i++) s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, SIBIU)[target].kind).toBe(2);
    expect(s.counties[SIBIU].construction).toMatchObject({
      weeks: 7,
      total: 8,
    });
    s = endWeek(gd, s, quiet);
    expect(countyBuildings(gd, s, SIBIU)[target]).toMatchObject({
      kind: 3,
      style: 0,
      x: 101,
      y: 101,
    });
    expect(s.counties[SIBIU].construction).toBeUndefined();
  });
  it('pays material out for an upgrade that needs less of it, and takes it back on a cancel', () => {
    const OSTROV = 6;
    let s = started();
    const i = countyBuildings(gd, s, OSTROV).findIndex((b) => b.kind === 3);
    const b = countyBuildings(gd, s, OSTROV)[i];
    const src = gd.styles.find((t) => t.kind === 3 && t.style === 1)!.src;
    s = {
      ...s,
      counties: s.counties.map((c, n) =>
        n === OSTROV
          ? {
              ...c,
              owner: 'player' as const,
              upgraded: { [i]: { ...b, style: 1, x: 37, y: 63, src } },
            }
          : c
      ),
    };
    const site = upgradeSite(gd, countyBuildings(gd, s, OSTROV)[i], 3, 4)!;
    const order = { ...site, kind: 3, mode: 'upgrade', target: i } as const;
    // stronghold 1 to 4: (1700 - 1500, 255 - 330, 22 - 20) * 1.25, truncated toward zero
    expect(constructionCost(gd, s, OSTROV, order)).toEqual({
      gold: 250,
      material: -93,
      weeks: 2,
    });
    const poor = { ...s, res: { ...s.res, material: 0 } };
    const ordered = startConstruction(gd, poor, OSTROV, order);
    expect(ordered.res).toMatchObject({ gold: 2000 - 250, material: 93 });
    expect(cancelConstruction(ordered, OSTROV).res).toEqual(poor.res);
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
    // any later architecture will do, for its own price difference
    expect(constructionCost(gd, s, FAGARAS, { ...order, style: 2 })?.gold).toBe(
      625
    );
    s = startConstruction(gd, s, FAGARAS, order);
    expect(s.res.gold).toBe(2000 - 312);
    for (let i = 0; i < 2; i++) s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].built?.[0].style).toBe(1);
  });
  it('repairs damage for 1.1 times the damaged share of the price', () => {
    let s = started();
    const counties = [...s.counties];
    // Fagaras: building 0 is a fortification (style 0, strength 14280), building 2 a tower (no strength)
    counties[FAGARAS] = {
      ...counties[FAGARAS],
      damage: {
        0: { total: 7140, tiles: [[20, 25, 180]] },
        2: { total: 60, tiles: [] },
      },
    };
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
  it('keeps the damage of every siege until the repair is done', () => {
    let s = started();
    /** The Sultan attacks Fagaras and is beaten off; the battle reports what is left of the fortification. */
    const siege = (total: number, hp: number) =>
      applyBattle(
        gd,
        s,
        {
          county: FAGARAS,
          from: gd.counties[FAGARAS].neighbours[0],
          attacker: 'sultan',
          defender: 'player',
          attackers: { 0: 5 },
          defenders: s.counties[FAGARAS].army,
        },
        'defender',
        {},
        s.counties[FAGARAS].army,
        { damage: { 0: { total, tiles: [[20, 25, hp]] } } }
      );
    s = siege(3570, 180);
    expect(s.counties[FAGARAS].damage?.[0]).toEqual({
      total: 3570,
      tiles: [[20, 25, 180]],
    });
    s = endWeek(gd, s, quiet);
    // a quarter of the strength: 1.1 times a quarter of the price
    const order = {
      kind: 2,
      style: 0,
      x: 0,
      y: 0,
      mode: 'repair',
      target: 0,
    } as const;
    expect(constructionCost(gd, s, FAGARAS, order)).toEqual({
      gold: 68,
      material: 13,
      weeks: 2,
    });
    // the next siege counts on from there (the battle starts from the campaign's counter)
    s = siege(14280, -1);
    expect(constructionCost(gd, s, FAGARAS, order)).toEqual({
      gold: 275,
      material: 55,
      weeks: 8,
    });
    s = startConstruction(gd, s, FAGARAS, order);
    for (let i = 0; i < 7; i++) s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].damage?.[0]?.total).toBe(14280);
    s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].damage?.[0]).toBeUndefined();
    expect(s.counties[FAGARAS].construction).toBeUndefined();
  });
  it('repairs the damage of a save from before the counter as half or all of the strength', () => {
    const s = started();
    const counties = [...s.counties];
    counties[FAGARAS] = {
      ...counties[FAGARAS],
      damage: { 0: { total: 0, tiles: [], legacy: 1 } },
    };
    expect(
      constructionCost(gd, { ...s, counties }, FAGARAS, {
        kind: 2,
        style: 0,
        x: 0,
        y: 0,
        mode: 'repair',
        target: 0,
      })
    ).toEqual({ gold: 137, material: 27, weeks: 4 });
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
  it('allows one construction at a time in a county (FUN_00433843, counter 0x751390)', () => {
    let s = started();
    const tower = { kind: 1 as const, style: 0, mode: 'build' as const };
    s = startConstruction(gd, s, FAGARAS, { ...tower, x: 10, y: 10 });
    const gold = s.res.gold;
    const second = startConstruction(gd, s, FAGARAS, {
      ...tower,
      x: 30,
      y: 30,
    });
    expect(second).toBe(s);
    expect(second.res.gold).toBe(gold);
    // still refused in the weeks that follow, until the job is done
    s = endWeek(gd, s, quiet);
    expect(startConstruction(gd, s, FAGARAS, { ...tower, x: 30, y: 30 })).toBe(
      s
    );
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
  it('join the garrison as spy units when the county falls (FUN_0044a050)', () => {
    let s = started();
    s = orderMove(gd, s, FAGARAS, SIBIU, { 0: 10 });
    s = endWeek(gd, s, quiet);
    const b = s.battles.find((x) => x.county === SIBIU)!;
    s = {
      ...s,
      counties: s.counties.map((c, i) =>
        i === SIBIU ? { ...c, spies: 2, intel: { resources: true } } : c
      ),
    };
    s = applyBattle(gd, s, b, 'attacker', { 0: 8 }, {});
    expect(s.counties[SIBIU].army).toEqual({ 0: 8, 8: 2 });
    expect(s.counties[SIBIU].spies).toBe(0);
    expect(s.counties[SIBIU].intel).toBeUndefined();
  });
  it('are caught at 2% a week once armament is 5', () => {
    const counties = started().counties.map((c, i) =>
      i === SIBIU ? { ...c, owner: 'sultan' as const, spies: 1 } : c
    );
    const roll = () => 0.03; // under 5%, over 2%
    const titles = (researched: boolean) =>
      weeklySpies(gd, counties, roll, researched).map((m) => m.title);
    expect(titles(false)).toContain('A spy was caught!');
    expect(titles(true)).not.toContain('A spy was caught!');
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
    counties[FAGARAS].conditions = {
      0: [{ hp: 0.3 }, { blows: 2 }],
      3: [{ blows: 20 }, { hp: 0.5 }],
    };
    const w = { gd, counties, res: { ...s.res }, rand: () => 0 };
    const [fire] = EVENTS;
    // grain: a first draw of 0 is rolled again, so one sack goes
    expect(fire.run(w, FAGARAS)?.lines).toContain("We've lost 1 sacks of our");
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
    // the first units of the kind are the ones lost (FUN_0044546c), with their records
    expect(counties[FAGARAS].conditions).toEqual({ 0: [{ blows: 2 }] });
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
  it('queues a catch at 5% a spy (2% at armament 5), the first catch ending the rolls', () => {
    let counties = post(2);
    const caughtThenQuiet = [0.04, 0.99, 0.99, 0.99];
    let i = 0;
    const msgs = weeklySpies(gd, counties, () => caughtThenQuiet[i++]);
    expect(msgs.map((m) => m.title)).toContain('A spy was caught!');
    expect(msgs.find((m) => m.spyCaught === SIBIU)).toBeDefined();
    // the spy is only lost when the message is clicked away
    expect(counties[SIBIU].spies).toBe(2);
    counties = post(2);
    expect(
      weeklySpies(gd, counties, () => 0.04, true).map((m) => m.title)
    ).not.toContain('A spy was caught!');
  });
  it('loses one spy per caught message, and the reports with the last one (FUN_00433747)', () => {
    const counties = post(2, { resources: true, army: true });
    const one = loseCaughtSpy(counties, SIBIU);
    expect(one[SIBIU].spies).toBe(1);
    expect(one[SIBIU].intel).toEqual({ resources: true, army: true });
    const none = loseCaughtSpy(one, SIBIU);
    expect(none[SIBIU].spies).toBe(0);
    expect(none[SIBIU].intel).toBeUndefined();
    expect(loseCaughtSpy(none, SIBIU)[SIBIU].spies).toBe(0);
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
  const won = () => {
    let s = started();
    s = orderMove(gd, s, FAGARAS, SIBIU, { 0: 10 });
    s = endWeek(gd, s, quiet);
    // the attackers march off and arrive fresh, whatever they brought
    const b = s.battles.find((x) => x.county === SIBIU)!;
    expect(b).not.toHaveProperty('veterans');
    return applyBattle(
      gd,
      s,
      b,
      'attacker',
      { 0: 8 },
      {},
      {
        conditions: {
          attacker: { 0: [{ hp: 0.5, blows: 20 }, {}, { hp: 0.25 }] },
        },
      }
    );
  };

  it('stay with each unit after a battle and heal a tenth a week', () => {
    let s = won();
    expect(s.counties[SIBIU].conditions).toEqual({
      0: [{ hp: 0.5, blows: 20 }, {}, { hp: 0.25 }],
    });
    s = endWeek(gd, s, quiet);
    const [a, b, c] = s.counties[SIBIU].conditions![0]!;
    expect(a.hp).toBeCloseTo(0.6);
    expect(a.blows).toBe(20);
    expect(b).toEqual({});
    expect(c.hp).toBeCloseTo(0.35);
  });

  it('a unit that is healed and has struck no blow is fresh again', () => {
    let s = won();
    for (let i = 0; i < 8; i++) s = endWeek(gd, s, quiet);
    expect(s.counties[SIBIU].conditions).toEqual({ 0: [{ blows: 20 }] });
  });

  it('the first units of a kind march off, and arrive fresh', () => {
    let s = won();
    const fag = s.counties[FAGARAS].army[0] ?? 0;
    s = orderMove(gd, s, SIBIU, FAGARAS, { 0: 1 });
    expect(s.counties[SIBIU].conditions).toEqual({ 0: [{}, { hp: 0.25 }] });
    expect(s.counties[FAGARAS].army[0] ?? 0).toBe(fag);
    s = endWeek(gd, s, quiet);
    expect(s.counties[FAGARAS].army[0]).toBe(fag + 1);
    expect(s.counties[FAGARAS].conditions).toBeUndefined();
  });
});
