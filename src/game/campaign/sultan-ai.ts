import { BATTLE_KINDS, type GameData, type Kind } from '../data/gamedata';
import { garrison, garrisonPoints, roll } from './garrison';
import type { Army, CountyState, PendingBattle } from './state';
import { takeFirst } from './unit-condition';

/** The Sultan AI's own memory between weeks (DAT_00752210 and DAT_00752214), kept in the save. */
export interface SultanAi {
  /** Weeks since his last attack was launched; every week adds a percent to the chance of the next. */
  weeksSinceAttack: number;
  /** The county whose garrison is looked at this week; one per week, round and round. */
  cursor: number;
}
export const newSultanAi = (): SultanAi => ({
  weeksSinceAttack: 0,
  cursor: 0,
});

/** What a unit counts for when the Sultan weighs two armies (FUN_0043e7e7); juggernauts and spies fall in "the rest". */
const WEIGHT: Record<Kind, number> = {
  0: 1,
  1: 1,
  3: 3,
  5: 2,
  6: 4,
  7: 5,
  8: 2,
};
export const strength = (army: Army) =>
  (Object.entries(army) as [string, number][]).reduce(
    (sum, [k, n]) => sum + (WEIGHT[+k as Kind] ?? 2) * n,
    0
  );

/** The week (of the first year) before which he never attacks, and the size limits of the first year (FUN_0043e261). */
const NO_ATTACK_BEFORE_WEEK = 7;
const SMALL_ATTACK_BEFORE_WEEK = 20;
const SMALL_ATTACK = 15;
const BIG_ATTACK = 40;
/** The Sultan starts topping up his garrisons from week 4 (FUN_0043e7e7). */
const REINFORCE_FROM_WEEK = 4;

/** What an attack force spends per army drawn: a group of five costs 5, a knight 3, a juggernaut 2, a catapult 4, a cannon 5. */
const DRAW: { below: number; kind: Kind; batch: number; cost: number }[] = [
  { below: 25, kind: 0, batch: 5, cost: 5 },
  { below: 50, kind: 1, batch: 5, cost: 5 },
  { below: 70, kind: 3, batch: 1, cost: 3 },
  { below: 80, kind: 5, batch: 1, cost: 2 },
  { below: 90, kind: 7, batch: 1, cost: 5 },
  { below: 100, kind: 6, batch: 1, cost: 4 },
];

/**
 * Who goes with an attack of `size` (FUN_0043e261): armies are drawn from the county at random (25% a group of
 * swordsmen, 25% crossbowmen, 20% a knight, 10% a juggernaut, 10% a cannon, 10% a catapult) until the size is
 * spent. Only a county that holds a juggernaut, catapult or cannon attacks at all.
 *
 * In the EXE the county keeps what it sends (FUN_004472c9 never finds the records to take out), and its pools
 * allow several draws per army record; it also sends spies counted from the swordsmen's pool. This only sends
 * what is there, without spies, and a juggernaut is always added when the county has one left.
 */
export function composeAttack(
  army: Army,
  size: number,
  rand: () => number
): Army | null {
  if (!((army[5] ?? 0) + (army[6] ?? 0) + (army[7] ?? 0))) return null;
  const left: Army = { ...army };
  const sent: Army = {};
  const take = (kind: Kind, n: number) => {
    sent[kind] = (sent[kind] ?? 0) + n;
    left[kind] = (left[kind] ?? 0) - n;
  };
  let todo = size;
  for (let tries = 0; todo > 0 && tries < 1000; tries++) {
    const r = roll(rand, 100);
    const d = DRAW.find((x) => r < x.below)!;
    if ((left[d.kind] ?? 0) < d.batch) {
      // nothing of that kind to draw; stop once nothing at all is left
      if (!DRAW.some((x) => (left[x.kind] ?? 0) >= x.batch)) break;
      continue;
    }
    take(d.kind, d.batch);
    todo -= d.cost;
  }
  if (!sent[5] && (left[5] ?? 0) > 0) take(5, 1);
  return sent;
}

/** FUN_0043e71e: the counties in random order, each pick removed from the pool. */
export function shuffled(n: number, rand: () => number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i);
  return Array.from(
    { length: n },
    (_, i) => pool.splice(roll(rand, n - i), 1)[0]
  );
}

export interface SultanWorld {
  gd: GameData;
  counties: CountyState[];
  battles: PendingBattle[];
  ai: SultanAi;
  /** The week and year that has just begun: the EXE moves the calendar on before the Sultan moves. */
  week: number;
  year: number;
  rand: () => number;
  log: string[];
}

/**
 * The weekly top-up (FUN_0043e597): from week 4 he looks at one county a week, round and round, and when it is his
 * and borders one of ours, raises its garrison anew a quarter of the way (plus one point) to the county's target.
 */
function reinforce(w: SultanWorld) {
  const i = w.ai.cursor;
  w.ai.cursor = (i + 1) % w.counties.length;
  const c = w.counties[i];
  const borders = w.gd.counties[i].neighbours.some(
    (j) => w.counties[j].owner === 'player'
  );
  if (c.owner !== 'sultan' || !borders) return;
  const now = garrisonPoints(c.army);
  const target = w.gd.sultan.garrisonTarget[i];
  const points = now + Math.trunc((target - now) * 0.25 + 1);
  c.army = garrison(w.gd, i, Math.max(0, points), w.rand);
  c.conditions = undefined;
}

/** FUN_0043e261: the checks and caps an attack passes before it sets out; returns its size, or 0. */
function launchSize(w: SultanWorld, target: number, size: number) {
  const first = w.year === w.gd.startYear;
  if (first && w.week < NO_ATTACK_BEFORE_WEEK) return 0;
  if (w.battles.some((b) => b.county === target) || size <= SMALL_ATTACK)
    return 0;
  if (first && w.week < SMALL_ATTACK_BEFORE_WEEK) return SMALL_ATTACK;
  return first ? Math.min(size, BIG_ATTACK) : size;
}

/**
 * The Sultan's turn (FUN_0043e7e7): reinforce one county, then every county of his that borders one of ours, in
 * random order, may attack a neighbour of ours. He weighs his county against the target's (`p` = 0.75 A / (0.75 A +
 * D)); one week in five he ignores the odds (p = 1). The chance of an attack is max(5, 5 p + weeks since his last)
 * percent, and an attack takes 30% to 70% of his county's strength.
 */
export function sultanTurn(w: SultanWorld) {
  const { gd, counties, rand } = w;
  if (w.year > gd.startYear || w.week >= REINFORCE_FROM_WEEK) reinforce(w);
  const reckless = roll(rand, 100) < 20;
  for (const from of shuffled(counties.length, rand)) {
    const c = counties[from];
    if (c.owner !== 'sultan') continue;
    const neighbours = gd.counties[from].neighbours;
    if (!neighbours.some((j) => counties[j].owner !== 'sultan')) continue;
    const mine = strength(c.army);
    const to = shuffled(counties.length, rand).find(
      (j) => counties[j].owner === 'player' && neighbours.includes(j)
    );
    if (to === undefined || mine <= 0) continue;
    const p = reckless
      ? 1
      : (0.75 * mine) / (0.75 * mine + strength(counties[to].army));
    const chance = Math.max(5, p * 5 + Math.max(0, w.ai.weeksSinceAttack));
    if (roll(rand, 100) >= chance) continue;
    const size = launchSize(
      w,
      to,
      Math.trunc((mine * (roll(rand, 5) + 3)) / 10)
    );
    if (!size) continue;
    w.ai.weeksSinceAttack = 0;
    const sent = composeAttack(c.army, size, rand);
    if (!sent || !Object.keys(sent).length) continue;
    for (const [k, n] of Object.entries(sent)) {
      const left = (c.army[+k as Kind] ?? 0) - (n ?? 0);
      if (left > 0) c.army[+k as Kind] = left;
      else delete c.army[+k as Kind];
    }
    // the first units of each kind march (FUN_0044889e -> FUN_004472c9) and arrive fresh, like ours
    c.conditions = takeFirst(c.conditions, sent).left;
    w.battles.push({
      county: to,
      from,
      attacker: 'sultan',
      defender: 'player',
      attackers: sent,
      defenders: Object.fromEntries(
        BATTLE_KINDS.filter((k) => counties[to].army[k]).map((k) => [
          k,
          counties[to].army[k],
        ])
      ),
    });
    w.log.push(
      `The Sultan's army marches from ${gd.counties[from].name} on ${gd.counties[to].name}!`
    );
  }
  w.ai.weeksSinceAttack++;
}
