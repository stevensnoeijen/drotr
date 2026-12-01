import type { Building } from '../data/gamedata';
import { BUILD_INCOME, BUILD_NAMES, type Construction } from './construction';
import { eventName, weeklyEvent } from './events';
import {
  ARMAMENT_NEEDED,
  advanceUpgrades,
  unitStat,
  type Track,
} from './levels';
import {
  BATCH,
  BATTLE_KINDS,
  KIND_NAMES,
  type GameData,
  type Kind,
} from '../data/gamedata';

export type Side = 'player' | 'sultan' | 'boyar';
export type Army = Partial<Record<Kind, number>>;
export interface CountyState {
  owner: Side;
  army: Army;
  training: Partial<Record<Kind, number>>;
  /** Buildings we put up (Constructions tab), after the EXE's own placements. */
  built?: Building[];
  construction?: Construction;
  /** Damaged (1) or ruined (2) buildings by index into countyBuildings(); a damaged castle's gate stands open. */
  damage?: Record<number, 1 | 2>;
  /** Income changes from events and finished buildings. */
  bonus?: Partial<Resources>;
  /** Our spies stationed in this (enemy) county, and what they have reported so far. */
  spies?: number;
  intel?: {
    resources?: boolean;
    army?: boolean;
    buildings?: boolean;
    map?: boolean;
  };
  /** Veterans among the troops here (they fight with the upgraded unit stats). */
  veterans?: Army;
  /** Health of the troops here, 0..1 (wounds carried over from battles and disease); heals each week. */
  health?: number;
}
export interface Message {
  title: string;
  lines: string[];
}
export interface History {
  gold: number;
  material: number;
  men: number;
  food: number;
  army: number;
}
export interface Resources {
  gold: number;
  material: number;
  men: number;
  food: number;
}
export interface PendingBattle {
  county: number;
  from: number;
  attacker: Side;
  defender: Side;
  attackers: Army;
  defenders: Army;
  /** veterans among the attackers and their health */ veterans?: Army;
  health?: number;
}
/** A battle in progress, so a save made mid-battle resumes where it was left (units, camera and shadow of war). */
export interface BattleSnapshot {
  county: number;
  units: {
    kind: Kind;
    side: 0 | 1;
    x: number;
    y: number;
    hp: number;
    dir: number;
    mind?: 'coward' | 'normal' | 'berserk';
    hold?: boolean;
    veteran?: boolean;
  }[];
  camera: { x: number; y: number; scale: number };
  fog: string; // base64 of the 128x128 fog bytes
  elapsed: number;
  gates?: boolean[]; // open (true) or shut, per castle gate
}
export interface GameState {
  version: 1;
  week: number;
  year: number;
  res: Resources;
  sultan: Resources;
  /** Armament level 1..5 (DAT_0046b7d8): which units can be trained and which fight with their upgraded stats. */
  armament: number;
  /** Architecture level 1..4 (DAT_0046b7dc): which buildings can be built. */
  architecture: number;
  /** Week counters of the armament and architecture upgrades under way (0 or missing: none). */
  upgrading?: Partial<Record<Track, number>>;
  counties: CountyState[];
  orders: { from: number; to: number; army: Army; veterans?: Army }[];
  battles: PendingBattle[];
  log: string[];
  outcome?: 'won' | 'lost';
  battleSnapshot?: BattleSnapshot;
  /** Messages still to be read in the council, oldest first ("Next message - N"). */
  messages?: Message[];
  /** Resources and army size at the end of each week, for the council graphs. */
  history?: History[];
}

export const armySize = (a: Army) =>
  Object.values(a).reduce((s, n) => s + (n ?? 0), 0);
export const fighting = (a: Army): Army =>
  Object.fromEntries(BATTLE_KINDS.filter((k) => a[k]).map((k) => [k, a[k]]));
const add = (a: Army, b: Army): Army => {
  const r = { ...a };
  for (const [k, n] of Object.entries(b))
    r[+k as Kind] = (r[+k as Kind] ?? 0) + (n ?? 0);
  return r;
};
const sub = (a: Army, b: Army): Army => {
  const r = { ...a };
  for (const [k, n] of Object.entries(b)) {
    const v = (r[+k as Kind] ?? 0) - (n ?? 0);
    if (v > 0) r[+k as Kind] = v;
    else delete r[+k as Kind];
  }
  return r;
};
const capArmy = (v: Army | undefined, a: Army): Army =>
  Object.fromEntries(
    Object.entries(v ?? {})
      .map(([k, n]) => [k, Math.min(n ?? 0, a[+k as Kind] ?? 0)])
      .filter(([, n]) => +n > 0)
  );
const scale = (a: Army, f: number): Army =>
  Object.fromEntries(
    Object.entries(a)
      .map(([k, n]) => [k, Math.floor((n ?? 0) * f)])
      .filter(([, n]) => +n > 0)
  );

/** Rough fighting value: hp x attack per unit from the EXE tables, at the given armament level (range never changes). */
export function power(gd: GameData, a: Army, armament = 1) {
  let p = 0;
  for (const k of BATTLE_KINDS)
    p +=
      (a[k] ?? 0) *
      unitStat(gd, armament, 'hp', k) *
      Math.max(1, unitStat(gd, armament, 'attack', k)) *
      (gd.units.range[k][0] ? 1.4 : 1);
  return p;
}

/**
 * New game as in the EXE: every county is held by the Sultan (owner flag 0x6f0fe4 = 1, garrisoned by FUN_004152d0),
 * and Vlad's army stands in Fagaras (county 3, FUN_00415550/FUN_00415320) to take its castle as the first mission.
 * Starting army = the seven FUN_00443f7f groups: 2x swordsmen, 2x crossbowmen, 1x knights, 2x juggernaut (one batch each).
 * Fagaras garrison: FUN_0041a110 special case = FUN_004175d0(3, building 0, 15) + FUN_004175d0(3, building 3, 5):
 * 15 men in the stronghold as groups of 5 that are randomly swordsmen or crossbowmen (FUN_00417180 mode 2) and
 * 5 crossbowmen in the tower (kind-1 building, mode 1). Other garrisons are 100..180 (Rasova 400)
 * in the EXE; we scale them by 1/6 to keep browser battles small (design choice).
 */
export const FAGARAS = 3;
export const FIRST_ENTRY_FROM = 2; // DAT_0074ff00 / DAT_0074fcc0 = entry table index 3*12+2 (Fagaras, arriving from Cuerta)
export function newGame(gd: GameData, rand = Math.random): GameState {
  const counties: CountyState[] = gd.counties.map((c) => {
    if (c.id === FAGARAS) {
      const sword = [0, 1, 2].filter(() => rand() < 0.5).length * 5;
      return {
        owner: 'sultan',
        army: { 0: sword, 1: 15 - sword + 5 },
        training: {},
      };
    }
    const n = Math.round(
      (c.name === 'Rasova' ? 400 : 100 + Math.floor(rand() * 80)) / 6
    );
    return {
      owner: 'sultan',
      army: {
        0: Math.round(n * 0.6),
        1: Math.round(n * 0.3),
        3: Math.max(1, Math.round(n * 0.1)),
      },
      training: {},
    };
  });
  const army: Army = { 0: 10, 1: 10, 3: 1, 5: 2 };
  return {
    version: 1,
    week: 1,
    year: gd.startYear,
    res: { gold: 60, material: 10, men: 20, food: 80 },
    sultan: { gold: 100, material: 20, men: 30, food: 100 },
    armament: 1,
    architecture: 1,
    counties,
    orders: [],
    battles: [
      {
        county: FAGARAS,
        from: FIRST_ENTRY_FROM,
        attacker: 'player',
        defender: 'sultan',
        attackers: army,
        defenders: fighting(counties[FAGARAS].army),
      },
    ],
    log: [
      `Anno Domini ${gd.startYear}. All Wallachia bows to the Sultan. Vlad's army stands before the castle of Fagaras.`,
    ],
  };
}

/** A loaded or continued game goes straight to the battle screen when a battle is pending (saved mid-battle or not). */
export const inBattle = (s: GameState) => !s.outcome && s.battles.length > 0;

/** What training one batch costs at the current armament level. */
export const trainingCost = (gd: GameData, s: GameState, k: Kind) => ({
  gold: unitStat(gd, s.armament, 'costGold', k),
  men: unitStat(gd, s.armament, 'costMen', k),
  material: unitStat(gd, s.armament, 'costMaterial', k),
});
export function canTrain(gd: GameData, s: GameState, county: number, k: Kind) {
  const c = s.counties[county];
  const cost = trainingCost(gd, s, k);
  return (
    c.owner === 'player' &&
    !c.training[k] &&
    ARMAMENT_NEEDED[k] <= s.armament &&
    s.res.gold >= cost.gold &&
    s.res.men >= cost.men &&
    s.res.material >= cost.material
  );
}
/**
 * Start training (FUN_00433192: pay gold/men, queue counter per county x kind). Clicking again cancels with a refund,
 * but only in the week it was paid: like the EXE, which refunds while the counter is still 1 ("Click to cancel").
 * That also keeps the refund equal to what was paid, as the price can only change with the armament at a week's end.
 */
export function toggleTraining(
  gd: GameData,
  s: GameState,
  county: number,
  k: Kind
): GameState {
  const c = s.counties[county];
  const cost = trainingCost(gd, s, k);
  const counties = [...s.counties];
  if (c.training[k]) {
    if (c.training[k] !== 1) return s;
    const training = { ...c.training };
    delete training[k];
    counties[county] = { ...c, training };
    return {
      ...s,
      counties,
      res: {
        ...s.res,
        gold: s.res.gold + cost.gold,
        men: s.res.men + cost.men,
        material: s.res.material + cost.material,
      },
    };
  }
  if (!canTrain(gd, s, county, k)) return s;
  counties[county] = { ...c, training: { ...c.training, [k]: 1 } };
  return {
    ...s,
    counties,
    res: {
      ...s.res,
      gold: s.res.gold - cost.gold,
      men: s.res.men - cost.men,
      material: s.res.material - cost.material,
    },
  };
}

/** Move troops to a neighbouring county: friendly moves happen at once, hostile ones become orders for the week's end. */
export function orderMove(
  gd: GameData,
  s: GameState,
  from: number,
  to: number,
  army: Army
): GameState {
  if (
    !gd.counties[from].neighbours.includes(to) ||
    s.counties[from].owner !== 'player'
  )
    return s;
  const have = s.counties[from].army;
  const send: Army = {};
  for (const [k, n] of Object.entries(army)) {
    const m = Math.min(n ?? 0, have[+k as Kind] ?? 0);
    if (m > 0) send[+k as Kind] = m;
  }
  if (!armySize(send)) return s;
  // veterans go along first (they are the ones who volunteer)
  const vets = capArmy(s.counties[from].veterans, send);
  const counties = [...s.counties];
  counties[from] = {
    ...counties[from],
    army: sub(have, send),
    veterans: sub(counties[from].veterans ?? {}, vets),
  };
  if (s.counties[to].owner === 'player') {
    const a = armySize(counties[to].army),
      b = armySize(send);
    const h =
      ((counties[to].health ?? 1) * a + (s.counties[from].health ?? 1) * b) /
      (a + b);
    counties[to] = {
      ...counties[to],
      army: add(counties[to].army, send),
      veterans: add(counties[to].veterans ?? {}, vets),
      health: h,
    };
    return { ...s, counties };
  }
  return {
    ...s,
    counties,
    orders: [...s.orders, { from, to, army: send, veterans: vets }],
  };
}
export function cancelOrder(s: GameState, i: number): GameState {
  const o = s.orders[i];
  const counties = [...s.counties];
  counties[o.from] = {
    ...counties[o.from],
    army: add(counties[o.from].army, o.army),
    veterans: add(counties[o.from].veterans ?? {}, o.veterans ?? {}),
  };
  return { ...s, counties, orders: s.orders.filter((_, j) => j !== i) };
}

/**
 * Deterministic-enough auto resolution (used for Sultan vs boyars and the "auto" button): survivors scale with power
 * ratio. The armament level picks the unit columns for both sides, as the EXE's per-type index does.
 */
export function autoResolve(
  gd: GameData,
  attackers: Army,
  defenders: Army,
  defenderBonus = 1.2,
  armament = 1
) {
  const pa = power(gd, attackers, armament),
    pd = power(gd, defenders, armament) * defenderBonus;
  if (pa > pd)
    return {
      winner: 'attacker' as const,
      attackers: scale(attackers, 1 - (pd / pa) * 0.7),
      defenders: {},
    };
  return {
    winner: 'defender' as const,
    attackers: {},
    defenders: scale(defenders, 1 - (pa / Math.max(pd, 1)) * 0.7),
  };
}

/** What a fought battle leaves behind besides the survivors: veterans and wounds per side, and broken castle gates. */
export interface BattleAftermath {
  veterans?: { attacker: Army; defender: Army };
  health?: { attacker: number; defender: number };
  damage?: Record<number, 1 | 2>;
}

/** Apply a finished battle (interactive or auto) to the campaign. */
export function applyBattle(
  gd: GameData,
  s: GameState,
  b: PendingBattle,
  winner: 'attacker' | 'defender',
  attackers: Army,
  defenders: Army,
  after: BattleAftermath = {}
): GameState {
  const counties = [...s.counties];
  const name = gd.counties[b.county].name;
  const here = counties[b.county];
  const damage = { ...here.damage, ...after.damage };
  let log: string;
  if (winner === 'attacker') {
    // the castle and what was built stand; training stops and our spies there come home
    counties[b.county] = {
      ...here,
      owner: b.attacker,
      army: attackers,
      training: {},
      construction: undefined,
      damage,
      spies: 0,
      intel: undefined,
      veterans: capArmy(after.veterans?.attacker, attackers),
      health: after.health?.attacker ?? 1,
    };
    log =
      b.attacker === 'player'
        ? `Victory! ${name} is ours.`
        : `${name} has fallen to the ${b.attacker === 'sultan' ? 'Sultan' : 'boyars'}.`;
  } else {
    counties[b.county] = {
      ...here,
      army: defenders,
      damage,
      veterans: capArmy(after.veterans?.defender, defenders),
      health: after.health?.defender ?? here.health,
    };
    if (b.attacker === 'player') {
      const f = counties[b.from];
      counties[b.from] = {
        ...f,
        army: add(f.army, attackers),
        veterans: add(
          f.veterans ?? {},
          capArmy(after.veterans?.attacker, attackers)
        ),
      };
    }
    log =
      b.defender === 'player'
        ? `The attack on ${name} was repelled.`
        : `Our attack on ${name} failed.`;
  }
  return checkOutcome({
    ...s,
    counties,
    battles: s.battles.filter((x) => x !== b),
    log: [...s.log, log],
  });
}

function checkOutcome(s: GameState): GameState {
  if (
    !s.counties.some((c) => c.owner === 'player') &&
    !s.battles.some((b) => b.attacker === 'player')
  )
    return {
      ...s,
      outcome: 'lost',
      log: [...s.log, 'Wallachia is lost. The Sultan rules from Tirgoviste.'],
    };
  if (!s.counties.some((c) => c.owner === 'sultan'))
    return {
      ...s,
      outcome: 'won',
      log: [
        ...s.log,
        'The Sultan is driven beyond the Danube. Wallachia is free!',
      ],
    };
  return s;
}

/** County income with the changes from events and finished buildings. */
export function countyIncome(gd: GameData, s: GameState, i: number): Resources {
  const inc = gd.counties[i].income,
    b = s.counties[i].bonus ?? {};
  return {
    gold: Math.max(0, inc.gold + (b.gold ?? 0)),
    material: Math.max(0, inc.material + (b.material ?? 0)),
    men: Math.max(0, inc.men + (b.men ?? 0)),
    food: Math.max(0, inc.food + (b.food ?? 0)),
  };
}

const INTEL_ORDER = ['resources', 'army', 'buildings', 'map'] as const;
const INTEL_TEXT = {
  resources: 'us resource information!',
  army: 'us army information!',
  buildings: 'us a building information!',
  map: 'us a detailed map of the',
};

/**
 * End of week (FUN_0043ebfb): training and constructions, county income into the owner's treasury, upkeep and
 * healing, spies, a random event, orders, the Sultan's moves, the calendar and the graphs' history.
 */
export function endWeek(
  gd: GameData,
  s: GameState,
  rand = Math.random
): GameState {
  const log: string[] = [];
  const messages: Message[] = [...(s.messages ?? [])];
  const counties = s.counties.map((c) => ({
    ...c,
    army: { ...c.army },
    training: { ...c.training },
    bonus: c.bonus && { ...c.bonus },
    damage: c.damage && { ...c.damage },
    built: c.built && [...c.built],
    construction: c.construction && { ...c.construction },
    intel: c.intel && { ...c.intel },
    veterans: c.veterans && { ...c.veterans },
  }));
  const res = { ...s.res },
    sul = { ...s.sultan };
  // armament and architecture upgrades come first, so this week's training already sees a new armament level
  const levels = advanceUpgrades(s);
  for (const t of levels.raised)
    log.push(
      `${t === 'armament' ? 'Armament' : 'Architecture'} raised to level ${levels[t]}.`
    );
  // training progress
  counties.forEach((c, i) => {
    for (const [ks, n] of Object.entries(c.training)) {
      const k = +ks as Kind;
      const t = (n ?? 0) + 1;
      if (t > unitStat(gd, levels.armament, 'buildTime', k)) {
        delete c.training[k];
        c.army[k] = (c.army[k] ?? 0) + BATCH[k];
        if (c.owner === 'player')
          log.push(
            `${BATCH[k]} ${KIND_NAMES[k]} ready in ${gd.counties[i].name}.`
          );
      } else c.training[k] = t;
    }
  });
  // constructions: done when their weeks are up
  counties.forEach((c, i) => {
    const k = c.construction;
    if (!k) return;
    k.weeks++;
    if (k.weeks < k.total) return;
    c.construction = undefined;
    const own = gd.buildings.filter((b) => b.county === i).length;
    if (k.mode === 'repair' && k.target !== undefined) {
      if (c.damage) delete c.damage[k.target];
      log.push(`The repairs in ${gd.counties[i].name} are finished.`);
      return;
    }
    const st = gd.styles.find((t) => t.kind === k.kind && t.style === k.style)!;
    if (k.mode === 'upgrade' && k.target !== undefined && k.target >= own) {
      // only our own buildings can be rebuilt bigger
      const b = c.built![k.target - own];
      c.built![k.target - own] = { ...b, style: st.style, src: st.src };
    } else
      (c.built ??= []).push({
        county: i,
        kind: k.kind,
        style: k.style,
        x: k.x,
        y: k.y,
        src: st.src,
      });
    const bonus = (c.bonus ??= {});
    for (const [r, v] of Object.entries(BUILD_INCOME[k.kind]))
      bonus[r as keyof Resources] =
        (bonus[r as keyof Resources] ?? 0) + (v ?? 0);
    messages.push({
      title: 'Building completed!',
      lines: [
        'The building of a',
        BUILD_NAMES[k.kind],
        eventName(gd, i),
        'has been',
        'successfully accomplished.',
        'The income of the county has',
        'now increased.',
      ],
    });
  });
  // income
  counties.forEach((c, i) => {
    const inc = countyIncome(gd, { ...s, counties }, i);
    const r = c.owner === 'player' ? res : c.owner === 'sultan' ? sul : null;
    if (r) {
      r.gold += inc.gold;
      r.material += inc.material;
      r.men += inc.men;
      r.food += inc.food;
    }
  });
  // upkeep (food) and desertion when starving
  let upkeep = 0;
  counties.forEach((c) => {
    if (c.owner === 'player')
      for (const k of BATTLE_KINDS)
        upkeep += (c.army[k] ?? 0) * unitStat(gd, levels.armament, 'upkeep', k);
  });
  res.food -= Math.round(upkeep / 4);
  if (res.food < 0) {
    res.food = 0;
    const i = counties.findIndex(
      (c) => c.owner === 'player' && (c.army[0] ?? 0) > 0
    );
    if (i >= 0) {
      const c = counties[i];
      c.army[0] = Math.floor((c.army[0] ?? 0) * 0.8);
      messages.push({
        title: 'Our men are deserting!',
        lines: [
          'Due to lack of food some',
          `of our men in ${eventName(gd, i)}`,
          'have deserted!',
        ],
      });
    }
  }
  // wounds heal a little every week
  for (const c of counties)
    if (c.health !== undefined && c.health < 1)
      c.health = Math.min(1, c.health + 0.15);
  // spies: each week they may report something new, or be caught
  counties.forEach((c, i) => {
    if (!c.spies || c.owner === 'player') return;
    const r = rand();
    if (r < 0.05) {
      c.spies = 0;
      messages.push({
        title: 'Disaster!',
        lines: [
          'Our spies in the county of',
          eventName(gd, i),
          'were discovered!',
          "Now they're all decapitated,",
          'God save their souls!',
        ],
      });
      return;
    }
    if (r < 0.12) {
      c.spies--;
      messages.push({
        title: 'A spy was caught!',
        lines: ["We've lost a spy in the", `province of ${eventName(gd, i)}`],
      });
      return;
    }
    if (r < 0.12 + 0.3 * Math.min(c.spies, 3)) {
      const next = INTEL_ORDER.find((k) => !c.intel?.[k]);
      if (!next) return;
      (c.intel ??= {})[next] = true;
      messages.push({
        title: 'Scouts reporting!',
        lines: [
          'Our spies in the',
          `county of ${eventName(gd, i)}`,
          'has succeeded in sending',
          INTEL_TEXT[next],
          ...(next === 'map' ? ['area!'] : []),
        ],
      });
    }
  });
  // a random event (texts from the EXE, effects designed)
  const battles: PendingBattle[] = [...s.battles];
  const ev = weeklyEvent({ gd, counties, res, battles, rand });
  if (ev) messages.push(ev);
  // player orders: spies alone take up their post, anything else attacks
  for (const o of s.orders) {
    const d = counties[o.to];
    const spies = o.army[8] ?? 0;
    const army = { ...o.army };
    delete army[8];
    if (spies) {
      d.spies = (d.spies ?? 0) + spies;
      log.push(
        `${spies} ${spies > 1 ? 'spies have' : 'spy has'} slipped into ${gd.counties[o.to].name}.`
      );
    }
    if (armySize(army))
      battles.push({
        county: o.to,
        from: o.from,
        attacker: 'player',
        defender: d.owner,
        attackers: army,
        defenders: fighting(d.army),
        veterans: o.veterans,
        health: counties[o.from].health,
      });
  }
  // Sultan AI (design): recruit in frontier counties, then attack the weakest neighbour if clearly stronger.
  const sultanCounties = counties
    .map((c, i) => [c, i] as const)
    .filter(([c]) => c.owner === 'sultan');
  for (const [c] of sultanCounties) {
    while (sul.gold >= 10 && sul.men >= 5 && rand() < 0.7) {
      const k: Kind = rand() < 0.6 ? 0 : rand() < 0.7 ? 1 : 3;
      c.army[k] = (c.army[k] ?? 0) + BATCH[k];
      sul.gold -= gd.units.costGold[k][0] + 2;
      sul.men -= gd.units.costMen[k][0];
    }
  }
  for (const [c, i] of s.week < 4 ? [] : sultanCounties) {
    // grace period while the Sultan musters (design choice)
    const targets = gd.counties[i].neighbours.filter(
      (j) =>
        counties[j].owner !== 'sultan' && !battles.some((b) => b.county === j)
    );
    if (!targets.length) continue;
    const t = targets.reduce((a, b) =>
      power(gd, counties[a].army, levels.armament) <=
      power(gd, counties[b].army, levels.armament)
        ? a
        : b
    );
    const send = scale(fighting(c.army), 0.7);
    if (
      power(gd, send, levels.armament) <
        power(gd, counties[t].army, levels.armament) * 1.6 ||
      armySize(send) < 5 ||
      rand() < 0.4
    )
      continue;
    c.army = sub(c.army, send);
    const b: PendingBattle = {
      county: t,
      from: i,
      attacker: 'sultan',
      defender: counties[t].owner,
      attackers: send,
      defenders: fighting(counties[t].army),
    };
    if (b.defender === 'player') {
      battles.push(b);
      log.push(
        `The Sultan's army marches from ${gd.counties[i].name} on ${gd.counties[t].name}!`
      );
    } else {
      const r = autoResolve(gd, b.attackers, b.defenders, 1.2, levels.armament);
      if (r.winner === 'attacker') {
        counties[t] = {
          ...counties[t],
          owner: 'sultan',
          army: r.attackers,
          training: {},
          construction: undefined,
        };
        log.push(
          `The Sultan has taken ${gd.counties[t].name} from the boyars.`
        );
      } else
        counties[t] = {
          ...counties[t],
          army: { ...counties[t].army, ...r.defenders },
        };
    }
  }
  // calendar: 52 weeks per year (DAT_00752040 / DAT_0048ea98)
  let week = s.week + 1,
    year = s.year;
  if (week > 52) {
    week = 1;
    year++;
  }
  const d = (k: keyof Resources) => {
    const v = res[k] - s.res[k];
    return `${v >= 0 ? '+' : ''}${v}`;
  };
  log.push(
    `Treasury: ${d('gold')} gold, ${d('material')} wood, ${d('food')} food, ${d('men')} men.`
  );
  const army = counties.reduce(
    (n, c) => n + (c.owner === 'player' ? armySize(fighting(c.army)) : 0),
    0
  );
  const history = [
    ...(s.history ?? []),
    {
      gold: res.gold,
      material: res.material,
      men: res.men,
      food: res.food,
      army,
    },
  ].slice(-30);
  return checkOutcome({
    ...s,
    week,
    year,
    armament: levels.armament,
    architecture: levels.architecture,
    upgrading: levels.upgrading,
    res,
    sultan: sul,
    counties,
    orders: [],
    battles,
    messages,
    history,
    log: [...s.log, `— Week ${week}, ${year} —`, ...log].slice(-60),
  });
}

/**
 * Cinematics after a battle (FUN_00449017 picks index (lost ? 1 : 0) + (county was ours ? 1 : 3)): a county we held
 * and kept -> Strong, held and lost -> Tower, attacked and taken -> Flag, attacked and failed -> Hang. Game over plays
 * Hang (same function, all our armies gone) and victory End (FUN_0043ebfb, no county left to the Sultan).
 */
export function cinematicsFor(prev: GameState, next: GameState): string[] {
  const out: string[] = [];
  for (const b of prev.battles) {
    if (
      next.battles.includes(b) ||
      (b.attacker !== 'player' && b.defender !== 'player')
    )
      continue;
    const attackerWon = next.counties[b.county].owner === b.attacker;
    out.push(
      b.attacker === 'player'
        ? attackerWon
          ? 'flag'
          : 'hang'
        : attackerWon
          ? 'tower'
          : 'strong'
    );
  }
  if (!prev.outcome && next.outcome === 'lost') return ['hang'];
  if (!prev.outcome && next.outcome === 'won') out.push('end');
  return out;
}
