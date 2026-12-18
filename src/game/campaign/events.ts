import type { GameData, Kind } from '../data/gamedata';
import { eventCounty, eventMessage, type EventKey } from './messages';
import type { Army, CountyState, Message, Resources } from './state';
import { takeFirst } from './unit-condition';

/**
 * Random weekly events as the EXE plays them (end of week, FUN_0043ebfb). There is no "one event per week":
 * every county rolls every event on its own, each with a chance of 2 in 5000 (the EXE's threshold table at
 * 0x750ea8 holds 2 for all of them), so several can fire in one week and most weeks bring none. Events that
 * hit our own counties roll in counties we hold; the spies' "decapitated" event rolls in Turkish counties.
 *
 * The EXE's other event texts (farmers' rebellion, ale, brawls, saboteurs, taxes, castle collapse, rain,
 * captured spy, surgeons, planning, defectors ...) are never queued by any code in the English build, so they
 * do not occur here either.
 */
export interface EventWorld {
  gd: GameData;
  counties: CountyState[];
  res: Resources;
  rand: () => number;
}
/** The EXE rolls `rand(5000) < 2` per county per event. */
export const EVENT_ODDS = { chance: 2, outOf: 5000 };

const roll = (w: EventWorld, n: number) => Math.floor(w.rand() * n);
const units = (a: Army) => Object.values(a).reduce((s, n) => s + (n ?? 0), 0);
/** The type of the county's first unit; the EXE takes casualties from it alone. */
const firstKind = (a: Army) =>
  Object.keys(a)
    .map((k) => Number(k) as Kind)
    .find((k) => (a[k] ?? 0) > 0);
/** The county loses `n` units of kind `k`: the first ones of the kind (FUN_0044546c), so their records go with them. */
const take = (c: CountyState, k: Kind, n: number) => {
  const a = c.army;
  const had = a[k] ?? 0;
  const lost = Math.min(had, n);
  if (had - lost > 0) a[k] = had - lost;
  else delete a[k];
  c.conditions = takeFirst(c.conditions, { [k]: lost }).left;
  return lost;
};
/**
 * trunc(rand(k)/100 * total), at least 1; a draw that comes out as 0 is rolled again (the EXE rolls twice and
 * keeps the second roll whenever the first gives less than 1).
 */
const share = (w: EventWorld, k: number, total: number) => {
  const n = Math.trunc((roll(w, k) / 100) * total);
  return n < 1 ? 1 : Math.trunc((roll(w, k) / 100) * total);
};
/** A county's material income per week, with what events and buildings added. */
const materialIncome = (w: EventWorld, c: number) =>
  Math.max(
    0,
    w.gd.counties[c].income.material + (w.counties[c].bonus?.material ?? 0)
  );

export interface WeeklyEvent {
  /** Rolled in counties we hold ('player') or in Turkish ones ('sultan'). */
  owner: 'player' | 'sultan';
  run: (w: EventWorld, c: number) => Message | null;
}

/** Casualties from the first unit type, of `percent` (0..percent-1) of the county's units, at least one. */
const casualties = (w: EventWorld, c: number, percent: number) => {
  const a = w.counties[c].army;
  const k = firstKind(a);
  if (k === undefined) return 0;
  return take(w.counties[c], k, share(w, percent, units(a)));
};

/** The event's message in the current language, with the county it happened in. */
const found = (
  w: EventWorld,
  c: number,
  key: EventKey,
  values: Record<string, number> = {}
): Message => eventMessage(key, { county: eventCounty(w.gd, c), ...values });

/** In the order the EXE tests them (msgId 2, 3, 6, 7, 8, 9, 0x17..0x1b, 4). */
export const EVENTS: WeeklyEvent[] = [
  {
    // 2: storehouse fire, 0-9% of the grain
    owner: 'player',
    run: (w, c) => {
      const n = share(w, 10, w.res.food);
      w.res.food = Math.max(0, w.res.food - n);
      return found(w, c, 'storehouseFire', { count: n });
    },
  },
  {
    // 3: disease at the barracks, 0-24% of the county's units
    owner: 'player',
    run: (w, c) => {
      const n = casualties(w, c, 25);
      if (!n) return null;
      return found(w, c, 'barracksDisease', { count: n });
    },
  },
  {
    // 6: contaminated wells, 0-4% of the county's units
    owner: 'player',
    run: (w, c) => {
      if (!casualties(w, c, 5)) return null;
      return found(w, c, 'wellsContaminated');
    },
  },
  {
    // 7: a week of this county's building material lost
    owner: 'player',
    run: (w, c) => {
      w.res.material = Math.max(0, w.res.material - materialIncome(w, c));
      return found(w, c, 'shipSunk');
    },
  },
  {
    // 8: two knights duel, needs two knights in the county
    owner: 'player',
    run: (w, c) => {
      const a = w.counties[c].army;
      if ((a[3] ?? 0) < 2) return null;
      take(w.counties[c], 3, 2);
      return found(w, c, 'knightsDuel');
    },
  },
  {
    // 9: men leave for lack of courtesans, 0-4% of the county's units
    owner: 'player',
    run: (w, c) => {
      if (!casualties(w, c, 5)) return null;
      return found(w, c, 'courtesans');
    },
  },
  {
    // 0x17: hidden treasure, 56..555 gold
    owner: 'player',
    run: (w, c) => {
      const g = 56 + roll(w, 500);
      w.res.gold += g;
      return found(w, c, 'treasureFound', { gold: g });
    },
  },
  {
    // 0x18: hidden storehouse, 51..500 grain
    owner: 'player',
    run: (w, c) => {
      const n = 51 + roll(w, 450);
      w.res.food += n;
      return found(w, c, 'storehouseFound', { count: n });
    },
  },
  {
    // 0x19: 2..8 hidden cannons
    owner: 'player',
    run: (w, c) => hidden(w, c, 7, 'cannonsFound'),
  },
  {
    // 0x1a: 2..8 hidden catapults
    owner: 'player',
    run: (w, c) => hidden(w, c, 6, 'catapultsFound'),
  },
  {
    // 0x1b: iron found, the county's material income grows by a tenth (truncated), for good
    owner: 'player',
    run: (w, c) => {
      const now = materialIncome(w, c);
      const cs = w.counties[c];
      cs.bonus = {
        ...cs.bonus,
        material: (cs.bonus?.material ?? 0) + Math.trunc(now * 1.1) - now,
      };
      return found(w, c, 'ironFound');
    },
  },
  {
    // 4: our spies in a Turkish county are discovered; all of them die and the intel is gone
    owner: 'sultan',
    run: (w, c) => {
      const cs = w.counties[c];
      if (!(cs.spies ?? 0)) return null;
      cs.spies = 0;
      cs.intel = undefined;
      return found(w, c, 'spiesDiscovered');
    },
  },
];

function hidden(
  w: EventWorld,
  c: number,
  kind: Kind,
  key: 'cannonsFound' | 'catapultsFound'
): Message {
  const n = 2 + roll(w, 7);
  const a = w.counties[c].army;
  a[kind] = (a[kind] ?? 0) + n;
  return found(w, c, key, { count: n });
}

/** Every county rolls every event on its own; the messages come back in the order the events fired. */
export function weeklyEvents(w: EventWorld): Message[] {
  const out: Message[] = [];
  w.counties.forEach((cs, c) => {
    for (const e of EVENTS) {
      if (cs.owner !== e.owner) continue;
      if (roll(w, EVENT_ODDS.outOf) >= EVENT_ODDS.chance) continue;
      const m = e.run(w, c);
      if (m) out.push(m);
    }
  });
  return out;
}
