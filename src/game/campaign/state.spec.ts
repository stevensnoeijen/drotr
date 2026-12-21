import { describe, expect, it } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';

import type { GameData } from '../data/gamedata';
import {
  applyBattle,
  armySize,
  canTrain,
  cancelOrderUnits,
  cinematicsFor,
  endWeek,
  GRAPH_WEEKS,
  newGame,
  orderMove,
  toggleTraining,
  trainingCost,
} from './state';
import { toggleUpgrade } from './levels';
import { type BuildKind, cancelConstruction } from './construction';
import { sultanUpkeep } from './upkeep';

// The game data comes from the CD's DRACULA.EXE: without the CD these tests skip.
const gd = cdGameData() as GameData;
const withCd = describe.runIf(hasCdGameData());
const TIRGO = 11,
  SNAGOV = 10,
  PITESTI = 7,
  FAGARAS = 3;
/** A started campaign: the opening battle for Fagaras won, Tirgo also ours. */
const started = () => {
  const s = newGame(gd, () => 0.5);
  const won = applyBattle(
    gd,
    s,
    s.battles[0],
    'attacker',
    { 0: 10, 1: 10, 3: 1 },
    {}
  );
  const counties = [...won.counties];
  counties[TIRGO] = {
    owner: 'player',
    army: { 0: 20, 1: 10, 3: 3 },
    training: {},
  };
  counties[SNAGOV] = { owner: 'boyar', army: { 0: 5, 1: 5 }, training: {} };
  return { ...won, counties };
};

withCd('campaign', () => {
  // The original's new game stock, read from DRACULA.EXE's start-up values (EXE_FORMATS.md, FUN_00416e10).
  it('starts a new campaign with the original stock', () => {
    const s = newGame(gd, () => 0.5);
    expect(s.res).toEqual({ gold: 50, material: 10, men: 50, food: 20 });
  });

  it('opens the council with the opening line as its first message, then the battle result', () => {
    const s = newGame(gd, () => 0.5);
    expect(s.messages).toEqual([{ title: 'Accounts', lines: [s.log[0]] }]);
    expect(s.log[0]).toContain('All Wallachia bows to the Sultan');
    const won = started();
    expect(won.messages?.[0].lines).toEqual([s.log[0]]);
    expect(won.messages).toHaveLength(2);
    expect(won.messages?.[1].lines).toEqual([won.log[won.log.length - 1]]);
  });

  it('uses the county graph recovered from the EXE', () => {
    expect(gd.counties[TIRGO].neighbours).toEqual(
      expect.arrayContaining([SNAGOV, PITESTI])
    );
    for (const c of gd.counties)
      for (const n of c.neighbours)
        expect(gd.counties[n].neighbours).toContain(c.id);
  });
  it('starts like the EXE: everything held by the Sultan and the battle for Fagaras pending', () => {
    const s = newGame(gd);
    expect(s.counties.every((c) => c.owner === 'sultan')).toBe(true);
    expect(s.battles[0]).toMatchObject({ county: FAGARAS, attacker: 'player' });
    const d = s.battles[0].defenders;
    expect((d[0] ?? 0) + (d[1] ?? 0)).toBe(20);
    expect(d[1]).toBeGreaterThanOrEqual(5); // 15 sword/crossbow + 5 tower crossbows
    expect(s.outcome).toBeUndefined();
    expect(
      applyBattle(gd, s, s.battles[0], 'defender', {}, { 0: 15 }).outcome
    ).toBe('lost');
    expect(
      applyBattle(gd, s, s.battles[0], 'attacker', { 0: 3 }, {}).counties[
        FAGARAS
      ].owner
    ).toBe('player');
  });
  it('trains units, paying and refunding costs', () => {
    let s = started();
    const gold = s.res.gold;
    s = toggleTraining(gd, s, TIRGO, 0);
    expect(s.res.gold).toBe(gold - gd.units.costGold[0][0]);
    expect(toggleTraining(gd, s, TIRGO, 0).res.gold).toBe(gold);
    for (let i = 0; i <= gd.units.buildTime[0][0]; i++)
      s = endWeek(gd, s, () => 0.99);
    expect(s.counties[TIRGO].army[0]).toBe(25);
  });
  it('trains only what the armament allows, at the column it has reached', () => {
    const s = started();
    expect(canTrain(gd, s, TIRGO, 5)).toBe(true); // juggernaut from armament 1
    expect(canTrain(gd, s, TIRGO, 3)).toBe(false); // knights from 2
    expect(canTrain(gd, { ...s, armament: 2 }, TIRGO, 3)).toBe(true);
    expect(canTrain(gd, { ...s, armament: 3 }, TIRGO, 7)).toBe(false);
    // spies cost and take more once armament 5 upgrades them
    expect(trainingCost(gd, { ...s, armament: 4 }, 8).gold).toBe(
      gd.units.costGold[8][0]
    );
    expect(trainingCost(gd, { ...s, armament: 5 }, 8).gold).toBe(
      gd.units.costGold[8][1]
    );
  });
  it('trains for gold and men only, like FUN_00433192, and blocks when either runs short', () => {
    const s = started();
    const cost = trainingCost(gd, s, 0);
    const noWood = { ...s, res: { ...s.res, material: 0 } };
    const next = toggleTraining(gd, noWood, TIRGO, 0);
    expect(next.counties[TIRGO].training[0]).toBe(1);
    expect(next.res.material).toBe(0);
    const poor = { ...s, res: { ...s.res, gold: cost.gold - 1 } };
    expect(canTrain(gd, poor, TIRGO, 0)).toBe(false);
    expect(toggleTraining(gd, poor, TIRGO, 0)).toBe(poor);
    const fewMen = { ...s, res: { ...s.res, men: cost.men - 1 } };
    expect(canTrain(gd, fewMen, TIRGO, 0)).toBe(false);
  });
  it('refunds training only in the week it was paid', () => {
    let s = toggleTraining(gd, started(), TIRGO, 0); // swordsmen
    s = endWeek(gd, s, () => 0.99);
    expect(s.counties[TIRGO].training[0]).toBe(2);
    expect(toggleTraining(gd, s, TIRGO, 0)).toBe(s);
  });
  it('collects county income each week', () => {
    const s = endWeek(gd, started(), () => 0.99);
    expect(s.res.gold).toBe(
      50 + gd.counties[TIRGO].income.gold + gd.counties[FAGARAS].income.gold
    );
    expect(s.week).toBe(2);
  });
  it('lets the Sultan march on a weakly held county of ours once the week ends', () => {
    const s = started();
    const counties = s.counties.map((c, i) =>
      i === FAGARAS
        ? { owner: 'player' as const, army: { 0: 1 }, training: {} }
        : c.owner === 'sultan'
          ? { ...c, army: { 0: 60, 1: 60, 3: 5, 5: 3 } }
          : c
    );
    // week 6 ends into week 7, the first week he may attack; a long wait since his last makes it certain
    const next = endWeek(
      gd,
      { ...s, week: 6, counties, ai: { weeksSinceAttack: 100, cursor: 0 } },
      () => 0.5
    );
    const b = next.battles.find(
      (x) => x.defender === 'player' && x.attacker === 'sultan'
    );
    expect(b).toBeDefined();
    expect(gd.counties[b!.county].neighbours).toContain(b!.from);
    expect(next.log.some((l) => l.includes('marches'))).toBe(true);
    expect(next.ai?.weeksSinceAttack).toBe(1);
  });
  it('keeps the troops that march into a county the Sultan attacks the same week', () => {
    const s = started();
    const home = gd.counties[TIRGO].neighbours.find((i) => i !== PITESTI)!;
    const counties = s.counties.map((c, i) =>
      i === TIRGO
        ? { owner: 'player' as const, army: { 0: 1 }, training: {} }
        : i === home
          ? {
              owner: 'player' as const,
              army: { 0: 200, 1: 200 },
              training: {},
            }
          : c.owner === 'sultan'
            ? { ...c, army: { 0: 60, 1: 60, 3: 5, 5: 3 } }
            : c
    );
    const ordered = orderMove(
      gd,
      { ...s, week: 6, counties, ai: { weeksSinceAttack: 100, cursor: 0 } },
      home,
      TIRGO,
      { 0: 20 }
    );
    const next = endWeek(gd, ordered, () => 0.5);
    const b = next.battles.find(
      (x) => x.defender === 'player' && x.county === TIRGO
    )!;
    expect(b).toBeDefined();
    // the troops that arrive take part in the defence ...
    expect(b.defenders[0]).toBe(21);
    // ... and, when it is held, they are in the county after it
    const held = applyBattle(gd, next, b, 'defender', b.attackers, { 0: 15 });
    expect(held.counties[TIRGO].army[0]).toBe(15);
  });
  it('keeps the Sultan from attacking in the first weeks', () => {
    const s = started();
    const next = endWeek(
      gd,
      { ...s, week: 5, ai: { weeksSinceAttack: 100, cursor: 0 } },
      () => 0.5
    );
    expect(next.battles.some((x) => x.attacker === 'sultan')).toBe(false);
    expect(next.ai?.weeksSinceAttack).toBe(101);
  });
  it('lets a starving army desert once a week and charges the Sultan gold for his', () => {
    const s = started();
    const starving = {
      ...s,
      res: { ...s.res, food: -500 },
      counties: s.counties.map((c, i) =>
        i === TIRGO
          ? {
              ...c,
              army: { 0: 20, 1: 10, 3: 3 },
              conditions: { 0: [1, 2, 3, 4, 5, 6].map((blows) => ({ blows })) },
            }
          : c
      ),
    };
    let first = true;
    // the first draw is the desertion roll (no spies); everything after it stays quiet
    const next = endWeek(gd, starving, () =>
      first ? ((first = false), 0) : 0.99
    );
    expect(
      next.messages?.some((m) => m.title === 'Our men are deserting!')
    ).toBe(true);
    expect(
      armySize(next.counties[TIRGO].army) +
        armySize(next.counties[FAGARAS].army)
    ).toBe(
      armySize(starving.counties[TIRGO].army) +
        armySize(starving.counties[FAGARAS].army) -
        5
    );
    // the last county drawn, Tirgoviste, loses its first five swordsmen with their records (FUN_0044546c)
    expect(next.counties[TIRGO].army[0]).toBe(15);
    expect(next.counties[TIRGO].conditions).toEqual({ 0: [{ blows: 6 }] });
    expect(next.res.food).toBeLessThan(0);
    const income = starving.counties.reduce(
      (n, c, i) => n + (c.owner === 'sultan' ? gd.counties[i].income.gold : 0),
      0
    );
    expect(next.sultan.gold).toBe(
      starving.sultan.gold + income - sultanUpkeep(starving.counties)
    );
  });
  it('turns an attack order into a battle and conquers on victory', () => {
    let s = orderMove(gd, started(), TIRGO, SNAGOV, { 0: 10, 1: 10 });
    expect(s.orders).toHaveLength(1);
    expect(armySize(s.counties[TIRGO].army)).toBe(13);
    s = endWeek(gd, s, () => 0.99);
    const b = s.battles.find((x) => x.county === SNAGOV)!;
    s = applyBattle(gd, s, b, 'attacker', { 0: 8 }, {});
    expect(s.counties[SNAGOV].owner).toBe('player');
  });
  /** Tirgo's other neighbour than Snagov, made ours with a few swordsmen. */
  const ownNeighbour = () => {
    const s = started();
    const to = gd.counties[TIRGO].neighbours.find((n) => n !== SNAGOV)!;
    const counties = [...s.counties];
    counties[to] = { owner: 'player', army: { 0: 2 }, training: {} };
    return { s: { ...s, counties }, to };
  };
  it('makes a move into our own county an order, merged with one of the same from and to (FUN_00440107)', () => {
    const { s, to } = ownNeighbour();
    let r = orderMove(gd, s, TIRGO, to, { 0: 5 });
    r = orderMove(gd, r, TIRGO, to, { 0: 3, 1: 2 });
    expect(r.orders).toEqual([{ from: TIRGO, to, army: { 0: 8, 1: 2 } }]);
    expect(r.counties[TIRGO].army).toEqual({ 0: 12, 1: 8, 3: 3 });
    expect(r.counties[to].army).toEqual({ 0: 2 });
  });
  it('keeps the records of merged orders in the order the units left', () => {
    const { s, to } = ownNeighbour();
    const counties = [...s.counties];
    counties[TIRGO] = {
      ...counties[TIRGO],
      conditions: { 0: [{ blows: 3 }, {}, { blows: 5 }] },
    };
    let r = orderMove(gd, { ...s, counties }, TIRGO, to, { 0: 2 });
    r = orderMove(gd, r, TIRGO, to, { 0: 1 });
    expect(r.orders[0].conditions).toEqual({
      0: [{ blows: 3 }, {}, { blows: 5 }],
    });
  });
  it('moves our troops into our county at the end of the week, after the Sultan, as fresh units', () => {
    const { s, to } = ownNeighbour();
    const counties = [...s.counties];
    counties[TIRGO] = { ...counties[TIRGO], conditions: { 0: [{ hp: 0.5 }] } };
    let r = orderMove(gd, { ...s, counties }, TIRGO, to, { 0: 5 });
    r = endWeek(gd, r, () => 0.99);
    expect(r.orders).toEqual([]);
    expect(r.counties[to].army[0]).toBe(7);
    expect(r.counties[to].conditions).toBeUndefined();
    expect(r.battles.some((b) => b.attacker === 'player')).toBe(false);
  });
  it('calls units back from an order with their records, and drops the order once empty', () => {
    const { s, to } = ownNeighbour();
    const counties = [...s.counties];
    counties[TIRGO] = {
      ...counties[TIRGO],
      conditions: { 0: [{ blows: 3 }, { blows: 4 }] },
    };
    let r = orderMove(gd, { ...s, counties }, TIRGO, to, { 0: 3, 1: 1 });
    r = cancelOrderUnits(r, TIRGO, to, 0, 1);
    expect(r.orders).toEqual([
      {
        from: TIRGO,
        to,
        army: { 0: 2, 1: 1 },
        conditions: { 0: [{ blows: 4 }] },
      },
    ]);
    expect(r.counties[TIRGO].army[0]).toBe(18);
    expect(r.counties[TIRGO].conditions).toEqual({ 0: [{ blows: 3 }] });
    r = cancelOrderUnits(r, TIRGO, to, 1, 1);
    r = cancelOrderUnits(r, TIRGO, to, 0, 5);
    expect(r.orders).toEqual([]);
    expect(r.counties[TIRGO].army).toEqual({ 0: 20, 1: 10, 3: 3 });
    // each call puts the units it brings back in front
    expect(r.counties[TIRGO].conditions).toEqual({
      0: [{ blows: 4 }, {}, { blows: 3 }],
    });
  });
  it('raises armament and architecture once their weeks are over', () => {
    let s = started();
    expect([s.armament, s.architecture]).toEqual([1, 1]);
    s = { ...s, res: { ...s.res, gold: 400 } };
    s = toggleUpgrade(s, 'armament'); // 150 gold, 7 weeks
    s = toggleUpgrade(s, 'architecture'); // 200 gold, 8 weeks
    expect(s.res.gold).toBe(50);
    for (let i = 0; i < 6; i++) s = endWeek(gd, s, () => 0.99);
    expect(s.armament).toBe(1);
    s = endWeek(gd, s, () => 0.99);
    expect(s.armament).toBe(2);
    expect(s.architecture).toBe(1);
    s = endWeek(gd, s, () => 0.99);
    expect(s.architecture).toBe(2);
    expect(s.upgrading).toEqual({ armament: 0, architecture: 0 });
    expect(s.log.some((l) => l === 'Armament raised to level 2.')).toBe(true);
  });
  it('does not lose the game in the weekly turn for holding no county', () => {
    const s = started();
    const bare = {
      ...s,
      battles: [],
      counties: s.counties.map((c) => ({ ...c, owner: 'sultan' as const })),
    };
    expect(endWeek(gd, bare, () => 0.99).outcome).toBeUndefined();
  });
  it('declares victory at the start of the next weekly turn, not after the battle that took the last county', () => {
    let s = started();
    const b = {
      county: 4,
      from: 7,
      attacker: 'player' as const,
      defender: 'sultan' as const,
      attackers: { 0: 1 },
      defenders: {},
    };
    s = {
      ...s,
      counties: s.counties.map((c, i) =>
        c.owner === 'sultan' && i !== 4 ? { ...c, owner: 'boyar' as const } : c
      ),
    };
    const taken = applyBattle(gd, s, b, 'attacker', { 0: 1 }, {});
    expect(taken.outcome).toBeUndefined();
    expect(cinematicsFor({ ...s, battles: [b] }, taken)).toEqual(['flag']);
    const next = endWeek(gd, taken, () => 0.99);
    expect(next.outcome).toBe('won');
    expect(next.week).toBe(taken.week);
    expect(cinematicsFor(taken, next)).toEqual(['end']);
  });
});

withCd('graph history', () => {
  it('adds the resources as they stood before the week was worked out', () => {
    const s = started();
    const next = endWeek(gd, s, () => 0.99);
    expect(next.res.gold).not.toBe(s.res.gold);
    expect(next.history).toEqual([
      {
        gold: s.res.gold,
        material: s.res.material,
        men: s.res.men,
        food: s.res.food,
        army: expect.any(Number),
      },
    ]);
  });
  it('keeps the last 20 weeks, dropping the oldest', () => {
    let s = started();
    const golds: number[] = [];
    for (let i = 0; i < 25; i++) {
      golds.push(s.res.gold);
      s = endWeek(gd, s, () => 0.99);
    }
    expect(s.history).toHaveLength(GRAPH_WEEKS);
    expect(s.history!.map((h) => h.gold)).toEqual(golds.slice(-20));
  });
});

withCd('spies in a county of ours that is attacked', () => {
  const attacked = () => {
    const s = started();
    const counties = [...s.counties];
    counties[TIRGO] = { ...counties[TIRGO], army: { 0: 5, 8: 2 } };
    const b = {
      county: TIRGO,
      from: SNAGOV,
      attacker: 'sultan' as const,
      defender: 'player' as const,
      attackers: { 0: 9 },
      defenders: { 0: 5 },
    };
    return { s: { ...s, counties, battles: [b] }, b };
  };

  it('stay in the county when we hold it', () => {
    const { s, b } = attacked();
    const after = applyBattle(gd, s, b, 'defender', {}, { 0: 4 });
    expect(after.counties[TIRGO].army).toEqual({ 0: 4, 8: 2 });
  });

  it('stay in the county as stationed spies when we lose it', () => {
    const { s, b } = attacked();
    const after = applyBattle(gd, s, b, 'attacker', { 0: 3 }, {});
    expect(after.counties[TIRGO]).toMatchObject({
      owner: 'sultan',
      army: { 0: 3 },
      spies: 2,
    });
  });
});

withCd('cinematics after a battle', () => {
  it('match the EXE: Flag / Hang for our attacks, Strong / Tower for our defence, Hang at game over', async () => {
    const s = newGame(gd, () => 0.5);
    const b = s.battles[0];
    expect(
      cinematicsFor(s, applyBattle(gd, s, b, 'attacker', { 0: 3 }, {}))
    ).toEqual(['flag']);
    expect(
      cinematicsFor(s, applyBattle(gd, s, b, 'defender', {}, { 0: 3 }))
    ).toEqual(['hang']);
    const held = applyBattle(gd, s, b, 'attacker', { 0: 3 }, {});
    const siege = {
      ...held,
      battles: [
        {
          county: FAGARAS,
          from: 1,
          attacker: 'sultan' as const,
          defender: 'player' as const,
          attackers: { 0: 9 },
          defenders: { 0: 3 },
        },
      ],
    };
    expect(
      cinematicsFor(
        siege,
        applyBattle(gd, siege, siege.battles[0], 'defender', {}, { 0: 2 })
      )
    ).toEqual(['strong']);
  });
});

withCd('training and construction in a county that changes hands', () => {
  const regained = (s: ReturnType<typeof started>) => {
    const counties = [...s.counties];
    counties[TIRGO] = { ...counties[TIRGO], owner: 'player' };
    return { ...s, counties };
  };

  it('gives a batch to the Sultan when the county is lost mid-training', () => {
    const s = started();
    const counties = [...s.counties];
    counties[TIRGO] = { ...counties[TIRGO], training: { 0: 1 } };
    const taken = applyBattle(
      gd,
      {
        ...s,
        counties,
        battles: [
          {
            county: TIRGO,
            from: SNAGOV,
            attacker: 'sultan',
            defender: 'player',
            attackers: { 0: 9 },
            defenders: { 0: 5 },
          },
        ],
      },
      {
        county: TIRGO,
        from: SNAGOV,
        attacker: 'sultan',
        defender: 'player',
        attackers: { 0: 9 },
        defenders: { 0: 5 },
      },
      'attacker',
      { 0: 9 },
      {}
    );
    expect(taken.counties[TIRGO].training).toEqual({ 0: 1 });
    let w = taken;
    for (let i = 0; i < 40 && w.counties[TIRGO].training[0]; i++)
      w = endWeek(gd, w, () => 0.99);
    expect(w.counties[TIRGO].training[0]).toBeUndefined();
    expect(w.counties[TIRGO].army[0]).toBeGreaterThan(
      taken.counties[TIRGO].army[0] ?? 0
    );
    expect(w.log.some((l) => l.includes('ready in'))).toBe(false);
  });

  it('gives a finished building to the Sultan and sends the message', () => {
    const s = started();
    const st = gd.styles.find((t) => t.kind >= 2)!;
    const c0 = s.counties[TIRGO];
    const counties = [...s.counties];
    counties[TIRGO] = {
      ...c0,
      construction: {
        kind: st.kind as BuildKind,
        style: st.style,
        x: 0,
        y: 0,
        weeks: 0,
        total: 1,
        mode: 'build',
      },
    };
    const b = {
      county: TIRGO,
      from: SNAGOV,
      attacker: 'sultan' as const,
      defender: 'player' as const,
      attackers: { 0: 9 },
      defenders: { 0: 5 },
    };
    const taken = applyBattle(
      gd,
      { ...s, counties, battles: [b] },
      b,
      'attacker',
      { 0: 9 },
      {}
    );
    expect(taken.counties[TIRGO].construction).toBeDefined();
    const w = endWeek(gd, taken, () => 0.99);
    expect(w.counties[TIRGO].construction).toBeUndefined();
    expect(w.counties[TIRGO].built).toHaveLength(1);
    expect(w.counties[TIRGO].owner).toBe('sultan');
    expect(w.log.some((l) => l.includes('is built in'))).toBe(false);
    expect(w.messages?.length).toBeGreaterThan(taken.messages?.length ?? 0);
  });

  it('gives the batch back to us when the county is won back first', () => {
    const s = started();
    const counties = [...s.counties];
    counties[TIRGO] = { ...counties[TIRGO], training: { 0: 1 } };
    const b = {
      county: TIRGO,
      from: SNAGOV,
      attacker: 'sultan' as const,
      defender: 'player' as const,
      attackers: { 0: 9 },
      defenders: { 0: 5 },
    };
    const taken = applyBattle(
      gd,
      { ...s, counties, battles: [b] },
      b,
      'attacker',
      { 0: 9 },
      {}
    );
    const back = regained(taken);
    let w = back;
    for (let i = 0; i < 40 && w.counties[TIRGO].training[0]; i++)
      w = endWeek(gd, w, () => 0.99);
    expect(w.log.some((l) => l.includes('ready in'))).toBe(true);
  });

  it('cannot be cancelled in a county we have lost', () => {
    const s = started();
    const counties = [...s.counties];
    counties[TIRGO] = {
      ...counties[TIRGO],
      owner: 'sultan',
      training: { 0: 1 },
    };
    const lost = { ...s, counties };
    expect(toggleTraining(gd, lost, TIRGO, 0)).toBe(lost);
  });

  it('cannot cancel a construction in a county we have lost', () => {
    const s = started();
    const st = gd.styles.find((t) => t.kind >= 2)!;
    const counties = [...s.counties];
    counties[TIRGO] = {
      ...counties[TIRGO],
      owner: 'sultan',
      construction: {
        kind: st.kind as BuildKind,
        style: st.style,
        x: 0,
        y: 0,
        weeks: 0,
        total: 3,
        mode: 'build',
      },
    };
    const lost = { ...s, counties };
    expect(cancelConstruction(lost, TIRGO)).toBe(lost);
  });
});
