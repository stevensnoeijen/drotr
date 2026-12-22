import type { Building } from '../data/gamedata';
import {
  BUILD_NAMES,
  incomeFactor,
  raisedIncome,
  type Construction,
} from './construction';
import { weeklyEvents } from './events';
import { ALL_KNOWN } from './known-land';
import { eventCounty, eventMessage } from './messages';
import { t } from '../i18n';
import { garrison, openingPoints } from './garrison';
import { weeklySpies } from './spies';
import { newSultanAi, sultanTurn, type SultanAi } from './sultan-ai';
import {
  healConditions,
  putFirst,
  takeFirst,
  tidyConditions,
  type Conditions,
} from './unit-condition';
import { chargeFood, sultanUpkeep } from './upkeep';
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
  /** The EXE's placements we upgraded, by index into countyBuildings(), as they stand now. */
  upgraded?: Record<number, Building>;
  /** Buildings we put up (Constructions tab), after the EXE's own placements. */
  built?: Building[];
  construction?: Construction;
  /** What sieges left of the damaged buildings, by index into countyBuildings(); intact ones are left out. */
  damage?: Record<number, BuildingDamage>;
  /** Income changes from events and finished buildings. */
  bonus?: Partial<Resources>;
  /** Our spies stationed in this (enemy) county (FUN_00449e9d), and what they have reported so far. */
  spies?: number;
  intel?: {
    resources?: boolean;
    army?: boolean;
    buildings?: boolean;
    map?: boolean;
  };
  /**
   * The wounds and blow counters of the units here, kept from one battle to the next (see `unit-condition.ts`); the
   * units without a record, and every unit when there is none, are fresh.
   */
  conditions?: Conditions;
  /** The battle fog kept here between battles, as runs of fog levels (see `known-land.ts`); none: all unexplored. */
  fog?: string;
  /**
   * Where our troops here stood when the last battle here ended, for the next one to start from (FUN_0044a4e0). Each
   * unit of a kind takes the next place of its kind; units without one are new since and join at the castle.
   * None: nothing kept, the troops are placed anew.
   */
  positions?: UnitPosition[];
}
/**
 * Where one of our units stood at the end of a battle: the top-left cell of its footprint, whether it held its post,
 * and its stance, which the EXE's unit record keeps too (nothing resets it when a battle starts).
 */
export interface UnitPosition {
  kind: Kind;
  x: number;
  y: number;
  hold?: boolean;
  mind?: 'coward' | 'normal' | 'berserk';
}
/**
 * What sieges left of a building, kept until it is repaired: the EXE's damage counter (the building record's +0x27c8)
 * and the hit points of its tiles (+0x30, saved with the game).
 */
export interface BuildingDamage {
  /** The damage of every hit on its walls, towers and gates added up (FUN_00410eb0); the repair follows it. */
  total: number;
  /** Its wall, tower and gate tiles below full hit points: county tile x and y, then the hit points. */
  tiles: [x: number, y: number, hp: number][];
  /**
   * A save from before the damage was counted, which kept only damaged (1) or ruined (2): the building counts half or
   * all of its strength as damage instead of `total` (0), and its tiles start damaged or destroyed.
   */
  legacy?: 1 | 2;
}
export interface Message {
  title: string;
  lines: string[];
  /** The county whose spy was caught: clicking the message away loses the spy (FUN_00433747). */
  spyCaught?: number;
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
const RESOURCES = [
  'gold',
  'material',
  'men',
  'food',
] as const satisfies readonly (keyof Resources)[];
export interface PendingBattle {
  county: number;
  from: number;
  attacker: Side;
  defender: Side;
  attackers: Army;
  defenders: Army;
}
/** A battle in progress, so a save made mid-battle resumes where it was left (units, camera and shadow of war). */
export interface BattleSnapshot {
  county: number;
  /** Taken during a visit to a county of ours, which resumes only as a visit. */
  visit?: true;
  units: {
    kind: Kind;
    side: 0 | 1;
    x: number;
    y: number;
    hp: number;
    dir: number;
    mind?: 'coward' | 'normal' | 'berserk';
    hold?: boolean;
    /** Blows and shots at units so far; a veteran has more than 15. */
    blows?: number;
    /** What a save from before the counter kept: whether the unit was a veteran. */
    veteran?: boolean;
  }[];
  /** The bodies lying on the field, which stay for the whole battle; a save from before has none. */
  corpses?: { kind: Kind; side: 0 | 1; x: number; y: number; dir: number }[];
  camera: { x: number; y: number; scale: number };
  fog: string; // base64 of the 128x128 fog bytes
  elapsed: number;
  gates?: boolean[]; // open (true) or shut, per castle gate
  /** Hit points of the wall, tower and gate tiles that were hit, by county tile; a save from before has none. */
  structures?: [x: number, y: number, hp: number][];
  /** Each building's damage counter so far; a save from before has none and counts on from the campaign's. */
  damage?: Record<number, number>;
}
export interface GameState {
  version: 1;
  week: number;
  year: number;
  res: Resources;
  sultan: Resources;
  /** The Sultan AI's memory between weeks; a save from before it has none and starts it fresh. */
  ai?: SultanAi;
  /** Armament level 1..5 (DAT_0046b7d8): which units can be trained and which fight with their upgraded stats. */
  armament: number;
  /** Architecture level 1..4 (DAT_0046b7dc): which buildings can be built. */
  architecture: number;
  /** Week counters of the armament and architecture upgrades under way (0 or missing: none). */
  upgrading?: Partial<Record<Track, number>>;
  counties: CountyState[];
  /** Our armies on the march; `conditions` holds the records of the units that left, should the order be cancelled. */
  orders: { from: number; to: number; army: Army; conditions?: Conditions }[];
  battles: PendingBattle[];
  log: string[];
  outcome?: 'won' | 'lost';
  /**
   * The county of ours being visited outside battle to place the troops (FUN_004496c9, the flag at 0x58fcd8). The
   * save keeps it, so a game saved during a visit loads straight back into it.
   */
  visit?: number;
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
 * 5 crossbowmen in the tower (kind-1 building, mode 1). Every other county is raised by `garrison` from the
 * EXE's own points (Rasova 400, the rest 100..179), unscaled.
 */
export const FAGARAS = 3;
export const FIRST_ENTRY_FROM = 2; // DAT_0074ff00 / DAT_0074fcc0 = entry table index 3*12+2 (Fagaras, arriving from Cuerta)
const OPENING = (gd: GameData) =>
  `Anno Domini ${gd.startYear}. All Wallachia bows to the Sultan. Vlad's army stands before the castle of Fagaras.`;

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
    return {
      owner: 'sultan',
      army: garrison(gd, c.id, openingPoints(c.name, rand), rand),
      training: {},
    };
  });
  const army: Army = { 0: 10, 1: 10, 3: 1, 5: 2 };
  return {
    version: 1,
    week: 1,
    year: gd.startYear,
    res: { gold: 50, material: 10, men: 50, food: 20 },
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
    log: [OPENING(gd)],
    // The council shows it in its first Accounts pop-up, once the first battle is over.
    messages: [{ title: 'Accounts', lines: [OPENING(gd)] }],
  };
}

/**
 * A loaded or continued game goes straight to the battle screen when a battle is pending (saved mid-battle or not)
 * or a county is being visited.
 */
export const inBattle = (s: GameState) =>
  !s.outcome && (s.battles.length > 0 || s.visit !== undefined);

/**
 * Visit a county of ours outside battle (FUN_004496c9), from the council's I key or a double-click on the county: its
 * troops can be placed on the battle screen, with no enemy. Only while no battle or game outcome is pending and no
 * visit is under way; otherwise the game is returned unchanged.
 */
export function startVisit(s: GameState, county: number): GameState {
  if (
    s.counties[county]?.owner !== 'player' ||
    s.battles.length ||
    s.outcome ||
    s.visit !== undefined
  )
    return s;
  return { ...s, visit: county, battleSnapshot: undefined };
}

/**
 * Back to the council from a visit (the Council button, or Leave): the troops keep where they stand, their wounds and
 * blows, and the buildings what they were hit (FUN_00448cbd). The rest of the battle's outcome is skipped
 * (FUN_00449017 with the visit flag set): no owner or fog change, no message and no game-over check, even with no
 * unit left. The kinds that never take the field (spies) stay as they were.
 */
export function endVisit(
  s: GameState,
  survivors: Army,
  after: BattleAftermath = {}
): GameState {
  if (s.visit === undefined) return s;
  const counties = [...s.counties];
  const here = counties[s.visit];
  // The spies stay at home over the visit, as over a defence (see applyBattle).
  const atHome = here.army[8] ?? 0;
  const army = atHome ? add(survivors, { 8: atHome }) : survivors;
  counties[s.visit] = {
    ...here,
    army,
    damage: { ...here.damage, ...after.damage },
    conditions: tidyConditions(after.conditions?.defender, army),
    positions: after.positions,
  };
  return { ...s, counties, visit: undefined, battleSnapshot: undefined };
}

/**
 * What training one batch costs at the current armament level: gold and men only. FUN_00433192 pays and refunds
 * from the costGold and costMen tables, and FUN_00435c96 greys out a button on those two alone; the material table
 * (0x492680) is read nowhere in the EXE.
 */
export const trainingCost = (gd: GameData, s: GameState, k: Kind) => ({
  gold: unitStat(gd, s.armament, 'costGold', k),
  men: unitStat(gd, s.armament, 'costMen', k),
});
export function canTrain(gd: GameData, s: GameState, county: number, k: Kind) {
  const c = s.counties[county];
  const cost = trainingCost(gd, s, k);
  return (
    c.owner === 'player' &&
    !c.training[k] &&
    ARMAMENT_NEEDED[k] <= s.armament &&
    s.res.gold >= cost.gold &&
    s.res.men >= cost.men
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
    // the Train tab only acts on our own counties: a batch in a county we lost cannot be cancelled
    if (c.training[k] !== 1 || c.owner !== 'player') return s;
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
    },
  };
}

/**
 * Move troops to a neighbouring county (FUN_00440107): they become an order for the week's end, into our own county
 * as much as into another's, as there are no immediate moves in the EXE. An order of the same from/to takes them in.
 */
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
  // The first units of each kind go (FUN_00446db0); the order keeps their records while it can still be cancelled.
  const { left, taken } = takeFirst(s.counties[from].conditions, send);
  const counties = [...s.counties];
  counties[from] = {
    ...counties[from],
    army: sub(have, send),
    conditions: left,
  };
  const i = s.orders.findIndex((o) => o.from === from && o.to === to);
  if (i < 0)
    return {
      ...s,
      counties,
      orders: [
        ...s.orders,
        { from, to, army: send, ...(taken && { conditions: taken }) },
      ],
    };
  const o = s.orders[i];
  const conditions = appendConditions(o.conditions, o.army, taken);
  const merged = {
    from,
    to,
    army: add(o.army, send),
    ...(conditions && { conditions }),
  };
  return {
    ...s,
    counties,
    orders: s.orders.map((x, j) => (j === i ? merged : x)),
  };
}
/** The records `b` of units that join after the `count` units whose records are `a` (padded with fresh ones). */
function appendConditions(
  a: Conditions | undefined,
  count: Army,
  b: Conditions | undefined
): Conditions | undefined {
  if (!b) return a;
  const out: Conditions = { ...a };
  for (const k of BATTLE_KINDS) {
    const more = b[k];
    if (!more?.length) continue;
    const head = a?.[k] ?? [];
    const pad = Array.from(
      { length: Math.max(0, (count[k] ?? 0) - head.length) },
      () => ({})
    );
    out[k] = [...head, ...pad, ...more];
  }
  return out;
}
/**
 * Calls `n` units of `kind` back from the order from `from` to `to` (a click on a moving icon, FUN_00434d94): they go
 * back to the front of their county with their records, and an order left empty is dropped.
 */
export function cancelOrderUnits(
  s: GameState,
  from: number,
  to: number,
  kind: Kind,
  n: number
): GameState {
  const i = s.orders.findIndex((o) => o.from === from && o.to === to);
  if (i < 0) return s;
  const o = s.orders[i];
  const m = Math.min(n, o.army[kind] ?? 0);
  if (m <= 0) return s;
  const back: Army = { [kind]: m };
  const { left, taken } = takeFirst(o.conditions, back);
  const counties = [...s.counties];
  const army = add(counties[from].army, back);
  counties[from] = {
    ...counties[from],
    army,
    conditions: tidyConditions(
      putFirst(counties[from].conditions, taken, back),
      army
    ),
  };
  const rest = sub(o.army, back);
  const kept = tidyConditions(left, rest);
  const orders = armySize(rest)
    ? s.orders.map((x, j) =>
        j === i
          ? { from, to, army: rest, ...(kept && { conditions: kept }) }
          : x
      )
    : s.orders.filter((_, j) => j !== i);
  return { ...s, counties, orders };
}
export function cancelOrder(s: GameState, i: number): GameState {
  const o = s.orders[i];
  const counties = [...s.counties];
  const army = add(counties[o.from].army, o.army);
  counties[o.from] = {
    ...counties[o.from],
    army,
    conditions: tidyConditions(
      putFirst(counties[o.from].conditions, o.conditions, o.army),
      army
    ),
  };
  return { ...s, counties, orders: s.orders.filter((_, j) => j !== i) };
}

/** What a fought battle leaves behind besides the survivors: the survivors' wounds and blows per side, and the damaged buildings. */
export interface BattleAftermath {
  conditions?: { attacker?: Conditions; defender?: Conditions };
  damage?: Record<number, BuildingDamage>;
  /** The county's battle fog as the battle left it (`knownAfter`). */
  fog?: string;
  /** Where our surviving units stood at the end. */
  positions?: UnitPosition[];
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
  // Spies never take the field: those at home in a county of ours are kept aside over the battle
  // (FUN_0044a0b5 -> FUN_00449e9d), and FUN_00449017 never touches that count.
  const atHome = b.defender === 'player' ? (here.army[8] ?? 0) : 0;
  // An army of ours that left the battle falls back to the county it came
  // from, or else the first neighbouring one we hold (FUN_00449017, FUN_0043c9b0).
  const ours = b.attacker === 'player' ? attackers : defenders;
  const lost =
    (b.attacker === 'player' && winner === 'defender') ||
    (b.defender === 'player' && winner === 'attacker');
  const back =
    b.attacker === 'player' && counties[b.from].owner === 'player'
      ? b.from
      : gd.counties[b.county].neighbours.find(
          (i) => i !== b.county && counties[i].owner === 'player'
        );
  // They join it as fresh units, as every unit that arrives in a county does (FUN_004463ad -> FUN_00456630).
  if (lost && back !== undefined && armySize(ours)) {
    const c = counties[back];
    counties[back] = { ...c, army: add(c.army, ours) };
  }
  if (winner === 'attacker') {
    // the castle and what was built stand, and training and construction go on with the county for its new owner
    // (FUN_00449017 clears neither). Our spies there join the garrison as spy
    // units (FUN_0044a050, run when the council opens right after the battle).
    counties[b.county] = {
      ...here,
      owner: b.attacker,
      army:
        b.attacker === 'player' && here.spies
          ? add(attackers, { 8: here.spies })
          : attackers,
      damage,
      // a county of ours that falls keeps them as spies stationed there
      spies: atHome,
      intel: undefined,
      // the units that took it keep their records from the battle; won with "auto", they are fresh
      conditions: tidyConditions(after.conditions?.attacker, attackers),
      // a county we win is all known land (FUN_00449017)
      fog: b.attacker === 'player' ? ALL_KNOWN : (after.fog ?? here.fog),
      // our troops that took it stay where they stood; a lost county keeps nothing of ours
      positions: b.attacker === 'player' ? after.positions : undefined,
    };
    log =
      b.attacker === 'player'
        ? `Victory! ${name} is ours.`
        : `${name} has fallen to the ${b.attacker === 'sultan' ? 'Sultan' : 'boyars'}.`;
  } else {
    counties[b.county] = {
      ...here,
      // held: they are back in the county (FUN_0043c9b0 -> FUN_0044a050)
      army: atHome ? add(defenders, { 8: atHome }) : defenders,
      damage,
      // Without an aftermath the first defenders keep their records.
      conditions: tidyConditions(
        after.conditions ? after.conditions.defender : here.conditions,
        defenders
      ),
      fog: after.fog ?? here.fog,
      // our troops that held it stay where they stood unless the battle reports new places
      positions:
        b.defender === 'player'
          ? (after.positions ?? here.positions)
          : undefined,
    };
    log =
      b.defender === 'player'
        ? `The attack on ${name} was repelled.`
        : `Our attack on ${name} failed.`;
  }
  return checkOutcome(
    {
      ...s,
      counties,
      battles: s.battles.filter((x) => x !== b),
      log: [...s.log, log],
      messages: [...(s.messages ?? []), { title: 'Accounts', lines: [log] }],
    },
    b.attacker === 'player' || b.defender === 'player'
  );
}

/**
 * Our last soldiers are gone: none in a county, marching or waiting for a battle. The EXE counts our units in any of
 * the twelve counties; the remake keeps a county's army with its owner, so a county the Sultan holds never has units of
 * ours.
 */
const noArmyLeft = (s: GameState): boolean =>
  !s.orders.length &&
  !s.battles.some((b) => b.attacker === 'player' || b.defender === 'player') &&
  !s.counties.some((c) => c.owner === 'player' && armySize(fighting(c.army)));

/**
 * The game is over once a battle of ours leaves no unit of ours in any county (FUN_00449017). Owning counties is never
 * checked. A lost game forgets every county's explored land, as FUN_00449017 sets all the fog grids back to 2.
 */
function checkOutcome(s: GameState, afterBattle = false): GameState {
  if (afterBattle && noArmyLeft(s))
    return {
      ...s,
      counties: s.counties.map((c) => ({ ...c, fog: undefined })),
      outcome: 'lost',
      log: [...s.log, 'Wallachia is lost. The Sultan rules from Tirgoviste.'],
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

/** Weeks the council graph holds: 20 points per series in the EXE's graph buffer `0x6f0a00`. */
export const GRAPH_WEEKS = 20;

/**
 * The graph's history with this week added, before anything of the week is worked out: FUN_0043ebfb shifts each of
 * the 5 series in `0x6f0a00` one point left and writes the resource's value (`0x5e8760`) as point 19, right after
 * the victory check and before research, training and income. The EXE stores value / 10; the graph does that
 * division when it draws, so the history keeps whole values.
 */
const graphWeek = (s: GameState): History[] =>
  [
    ...(s.history ?? []),
    {
      gold: s.res.gold,
      material: s.res.material,
      men: s.res.men,
      food: s.res.food,
      army: s.counties.reduce(
        (n, c) => n + (c.owner === 'player' ? armySize(fighting(c.army)) : 0),
        0
      ),
    },
  ].slice(-GRAPH_WEEKS);

/**
 * End of week (FUN_0043ebfb): training and constructions, county income into the owner's treasury, upkeep and
 * healing, spies, a random event, orders, the Sultan's moves, the calendar and the graphs' history.
 */
export function endWeek(
  gd: GameData,
  s: GameState,
  rand = Math.random
): GameState {
  // Victory is found at the very start of the weekly turn (FUN_0043ebfb): taking the last county only plays Flag and
  // the council stays open until the next End Turn.
  if (!s.counties.some((c) => c.owner === 'sultan'))
    return {
      ...s,
      outcome: 'won',
      log: [
        ...s.log,
        'The Sultan is driven beyond the Danube. Wallachia is free!',
      ],
    };
  const log: string[] = [];
  const messages: Message[] = [...(s.messages ?? [])];
  const counties = s.counties.map((c) => ({
    ...c,
    army: { ...c.army },
    training: { ...c.training },
    bonus: c.bonus && { ...c.bonus },
    damage: c.damage && { ...c.damage },
    built: c.built && [...c.built],
    upgraded: c.upgraded && { ...c.upgraded },
    construction: c.construction && { ...c.construction },
    intel: c.intel && { ...c.intel },
  }));
  const res = { ...s.res },
    sul = { ...s.sultan };
  // armament and architecture upgrades come first, so this week's training already sees a new armament level
  const history = graphWeek(s);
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
  // Constructions, done when their weeks are up (FUN_0043ebfb: the counter starts at 1 and the job is done once it is
  // over the weeks). A new building multiplies all four incomes of its county by the factor 0x48e9f0, which the EXE
  // sets to 1.0 once a week, before the counties: a finished castle sets it, and a bridge or tower finished in a
  // later county the same week is multiplied by what the castle left there.
  let factor = 1;
  counties.forEach((c, i) => {
    const k = c.construction;
    if (!k) return;
    // a job goes on whoever holds the county; only ours is reported in the log
    const mine = c.owner === 'player';
    k.weeks++;
    if (k.weeks < k.total) return;
    c.construction = undefined;
    const own = gd.buildings.filter((b) => b.county === i).length;
    if (k.mode === 'repair' && k.target !== undefined) {
      if (c.damage) delete c.damage[k.target];
      if (mine) log.push(`The repairs in ${gd.counties[i].name} are finished.`);
      return;
    }
    const st = gd.styles.find((t) => t.kind === k.kind && t.style === k.style)!;
    const done: Building = {
      county: i,
      kind: k.kind,
      style: k.style,
      x: k.x,
      y: k.y,
      src: st.src,
    };
    // An upgrade (FUN_00413940) leaves the income alone and sends no message. It builds the record anew through
    // FUN_0040f1b0, which clears the damage of a castle damaged in a siege and puts its walls back.
    if (k.mode === 'upgrade' && k.target !== undefined) {
      if (k.target >= own) c.built![k.target - own] = done;
      else (c.upgraded ??= {})[k.target] = done;
      if (c.damage) delete c.damage[k.target];
      if (mine)
        log.push(
          `The ${BUILD_NAMES[k.kind]} in ${gd.counties[i].name} is upgraded.`
        );
      return;
    }
    // FUN_00448997 places it; its own check of the site never fails here, as the site was free when the work began
    (c.built ??= []).push(done);
    if (mine)
      log.push(`A ${BUILD_NAMES[k.kind]} is built in ${gd.counties[i].name}.`);
    factor = incomeFactor(k.kind, k.style) ?? factor;
    const before = countyIncome(gd, { ...s, counties }, i);
    const after = raisedIncome(before, factor);
    const bonus = (c.bonus ??= {});
    for (const r of RESOURCES)
      if (after[r] !== before[r])
        bonus[r] = (bonus[r] ?? 0) + after[r] - before[r];
    // only castles bring the "Building completed!" message (0x29), whose text says the income has gone up
    if (k.kind >= 2)
      messages.push(
        eventMessage('buildingCompleted', {
          building: t(`buildings.${BUILD_NAMES[k.kind]}`),
          county: eventCounty(gd, i),
        })
      );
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
  // upkeep: our armies eat (and desert when the food is gone), the Sultan's cost him gold; wounds heal
  sul.gold -= sultanUpkeep(counties);
  const fed = chargeFood(counties, res.food, rand);
  res.food = fed.food;
  if (fed.deserted) {
    const { county, kind, units } = fed.deserted;
    const c = counties[county];
    c.army = sub(c.army, { [kind]: units });
    // FUN_0043e18f -> FUN_0044546c: the first units of the kind go
    c.conditions = takeFirst(c.conditions, { [kind]: units }).left;
    messages.push(
      eventMessage('deserting', { county: eventCounty(gd, county) })
    );
  }
  // every unit, ours and the Sultan's, heals a tenth of its full hit points (FUN_0043ebfb)
  for (const c of counties)
    c.conditions = tidyConditions(healConditions(c.conditions), c.army);
  // spies report or get caught, then the random events (the EXE's odds and effects)
  messages.push(...weeklySpies(gd, counties, rand, s.armament >= 5));
  const battles: PendingBattle[] = [...s.battles];
  messages.push(...weeklyEvents({ gd, counties, res, rand }));
  // player orders: into a county of ours they move after the Sultan's turn; spies alone take up their post, anything
  // else attacks
  const marches = s.orders.filter((o) => counties[o.to].owner === 'player');
  for (const o of s.orders) {
    const d = counties[o.to];
    if (d.owner === 'player') continue;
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
      });
  }
  // calendar: 52 weeks per year (DAT_00752040 / DAT_0048ea98); the Sultan moves in the new week
  let week = s.week + 1,
    year = s.year;
  if (week > 52) {
    week = 1;
    year++;
  }
  // the Sultan reinforces and attacks (FUN_0043e7e7)
  const ai = { ...(s.ai ?? newSultanAi()) };
  sultanTurn({ gd, counties, battles, ai, week, year, rand, log });
  // our moves into our own counties (FUN_0044049b -> FUN_00441d4b): the units arrive as fresh ones, as FUN_00441d4b
  // gives every unit that joins a county a new record (FUN_00456630), at full health and with no blows
  for (const o of marches)
    counties[o.to].army = add(counties[o.to].army, o.army);
  // The Sultan's attack waits for its battle with its units in the county lists (FUN_0044889e -> FUN_00444855), and the
  // battle takes the defenders from the list when it starts: our troops that just arrived fight in it.
  battles.forEach((b, i) => {
    if (b.attacker === 'sultan' && marches.some((o) => o.to === b.county))
      battles[i] = { ...b, defenders: fighting(counties[b.county].army) };
  });
  const d = (k: keyof Resources) => {
    const v = res[k] - s.res[k];
    return `${v >= 0 ? '+' : ''}${v}`;
  };
  log.push(
    `Treasury: ${d('gold')} gold, ${d('material')} wood, ${d('food')} food, ${d('men')} men.`
  );
  return {
    ...s,
    week,
    year,
    armament: levels.armament,
    architecture: levels.architecture,
    upgrading: levels.upgrading,
    res,
    sultan: sul,
    ai,
    counties,
    orders: [],
    battles,
    messages,
    history,
    log: [...s.log, `— Week ${week}, ${year} —`, ...log].slice(-60),
  };
}

/** The film after a battle of ours, won or lost. */
export const battleFilm = (playerAttacks: boolean, won: boolean): string =>
  playerAttacks ? (won ? 'flag' : 'hang') : won ? 'strong' : 'tower';

/**
 * Cinematics after a battle (FUN_00449017 picks index (lost ? 1 : 0) + (county was ours ? 1 : 3)): a county we held
 * and kept -> Strong, held and lost -> Tower, attacked and taken -> Flag, attacked and failed -> Hang. Game over plays
 * Hang (same function, all our armies gone) and victory End at the start of the next weekly turn (FUN_0043ebfb, no
 * county left to the Sultan), not right after the battle that took the last one.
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
    const playerAttacks = b.attacker === 'player';
    out.push(battleFilm(playerAttacks, attackerWon === playerAttacks));
  }
  if (!prev.outcome && next.outcome === 'lost') return ['hang'];
  if (!prev.outcome && next.outcome === 'won') out.push('end');
  return out;
}
