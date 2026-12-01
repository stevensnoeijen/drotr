import { BATTLE_KINDS, type GameData, type Kind } from '../data/gamedata';
import type {
  Army,
  CountyState,
  Message,
  PendingBattle,
  Resources,
} from './state';
import { BUILD_NAMES } from './construction';

/**
 * Random weekly events. The texts are the EXE's (strings 0x48ee00..0x491200, spliced together at run time with a
 * county name and numbers); which event fires, how often and how big its effect is were not recovered and are
 * design values. One event at most per week, in a county we hold (or where our spies are).
 */
export interface EventWorld {
  gd: GameData;
  counties: CountyState[];
  res: Resources;
  battles: PendingBattle[];
  rand: () => number;
}
/** County names as the event texts spell them (Tirgo is "Tirgoviste" there). */
export const eventName = (gd: GameData, i: number) =>
  gd.counties[i].name === 'Tirgo' ? 'Tirgoviste' : gd.counties[i].name;
const take = (a: Army, k: Kind, n: number) => {
  const had = a[k] ?? 0;
  const lost = Math.min(had, n);
  if (had - lost > 0) a[k] = had - lost;
  else delete a[k];
  return lost;
};
const men = (a: Army) => BATTLE_KINDS.filter((k) => k <= 1 && (a[k] ?? 0) > 0);

type Event = {
  weight: number;
  run: (w: EventWorld, c: number) => Message | null;
};
const pick = <T>(r: () => number, a: T[]) => a[Math.floor(r() * a.length)];

export const EVENTS: Event[] = [
  {
    weight: 3,
    run: (w, _county) => {
      const n = Math.min(w.res.food, 10 + Math.floor(w.rand() * 30));
      if (!n) return null;
      w.res.food -= n;
      return {
        title: 'Disaster!',
        lines: [`We have lost ${n} sacks of our`, 'grain!'],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const a = w.counties[c].army;
      const k = pick(w.rand, men(a));
      if (k === undefined) return null;
      const n = take(a, k, 2 + Math.floor(w.rand() * 4));
      return {
        title: 'Disaster!',
        lines: [
          'A fatal disease erupted at',
          `the baracks of ${eventName(w.gd, c)}.`,
          `${n} men died in terrible pain!`,
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const cs = w.counties[c];
      if (cs.owner !== 'player' || w.battles.some((b) => b.county === c))
        return null;
      const n = 5 + Math.floor(w.rand() * 10);
      w.battles.push({
        county: c,
        from: w.gd.counties[c].neighbours[0],
        attacker: 'boyar',
        defender: 'player',
        attackers: { 0: n },
        defenders: Object.fromEntries(
          BATTLE_KINDS.filter((k) => cs.army[k]).map((k) => [k, cs.army[k]])
        ),
      });
      return {
        title: 'Disaster!',
        lines: [
          'A rebellion of farmers, loyal',
          'to the turkish sultan, has',
          `erupted in the county of ${eventName(w.gd, c)}`,
          '. Now we must',
          'defeat those scoundrels!',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const a = w.counties[c].army;
      const n =
        take(a, 0, 1 + Math.floor(w.rand() * 3)) +
        take(a, 3, w.rand() < 0.5 ? 1 : 0);
      if (!n) return null;
      return {
        title: 'Disaster!',
        lines: [
          'The wells in the barracks of',
          eventName(w.gd, c),
          'have been',
          'contaminated. Some of our',
          'men and horses have died',
          'due to the putrescent water.',
          'May they rest in peace.',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, _county) => {
      const inc = w.gd.counties.reduce(
        (s, _, i) =>
          s +
          (w.counties[i].owner === 'player'
            ? w.gd.counties[i].income.material
            : 0),
        0
      );
      if (!inc) return null;
      w.res.material = Math.max(0, w.res.material - inc);
      return {
        title: 'Disaster!',
        lines: [
          'A shipping of building',
          'material sunk in the river of',
          "Donau. We've lost a whole",
          'weeks income of timber, stone',
          'and iron, and of course a',
          'good ship.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      if (take(w.counties[c].army, 3, 2) < 2) return null;
      return {
        title: 'Bad news!',
        lines: [
          `Two knights of the county of ${eventName(w.gd, c)}`,
          'fell in love with the',
          'same lady, and decided to',
          'fight each other to see who',
          'was worthy her. Sadly, both',
          'died in the wounds delivered',
          'in the combat.',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      if (!take(w.counties[c].army, 0, 1 + Math.floor(w.rand() * 4)))
        return null;
      return {
        title: 'Bad news!',
        lines: [
          'Due to lack of courtesans at',
          `the barracks of ${eventName(w.gd, c)}`,
          'some of the men have left',
          'their duty to find themselves',
          'pleasure in the nearby town.',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const k = w.counties[c].construction;
      if (!k) return null;
      k.total += 1 + Math.floor(w.rand() * 2);
      return {
        title: 'Disaster!',
        lines: [
          'The construction of the',
          BUILD_NAMES[k.kind],
          `in the county of ${eventName(w.gd, c)}`,
          'is delayed due to',
          'bad weather',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const g = Math.min(w.res.gold, 10 + Math.floor(w.rand() * 40));
      const n = take(w.counties[c].army, 0, 1 + Math.floor(w.rand() * 2));
      if (!g) return null;
      w.res.gold -= g;
      return {
        title: 'Bad news!',
        lines: [
          'Some of our gold has been',
          'stolen by our own soldiers.',
          `We have lost ${g}`,
          `gold and ${n}`,
          'soldiers. May God punish',
          'them for their crimes!',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const to = w.gd.counties[c].neighbours.find(
        (n) => w.counties[n].owner === 'player'
      );
      const a = w.counties[c].army;
      if (to === undefined || !(a[0] ?? 0)) return null;
      const n = take(a, 0, Math.min(a[0] ?? 0, 2 + Math.floor(w.rand() * 4)));
      const b = w.counties[to].army;
      b[0] = (b[0] ?? 0) + n;
      return {
        title: 'Bad news!',
        lines: [
          `Some of the soldiers in the`,
          `county of ${eventName(w.gd, c)}`,
          `moved to the county of ${eventName(w.gd, to)}`,
          'without you ordering',
          'them to. The reason for this,',
          `they say, is that the ale in ${eventName(w.gd, c)}`,
          'Taste like pig-piss.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const n = take(w.counties[c].army, 0, 1 + Math.floor(w.rand() * 3));
      if (!n) return null;
      return {
        title: 'Bad news!',
        lines: [
          'Some of the soldiers in the',
          `county of ${eventName(w.gd, c)}`,
          'were',
          'fighting each other over money',
          `${n} of the soldiers died, due`,
          'to heavy injuries.',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const cs = w.counties[c];
      if (!Object.keys(cs.army).length) return null;
      cs.health = Math.min(cs.health ?? 1, 0.55);
      return {
        title: 'Bad news!',
        lines: [
          `Our army in the county of ${eventName(w.gd, c)}`,
          'are suffering due',
          'to an unknown disease.',
          'Their health is poor.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const a = w.counties[c].army;
      if (!(a[3] ?? 0) || take(a, 0, 2) < 2) return null;
      w.counties[c].health = Math.min(w.counties[c].health ?? 1, 0.85);
      return {
        title: 'Bad news!',
        lines: [
          'During a combat practice in',
          `the county of ${eventName(w.gd, c)}`,
          'a knight was badly hurt.',
          'In anger, his friend killed the',
          'two soldiers, responsible for',
          'the accident.',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const n = Math.min(w.res.food, 20 + Math.floor(w.rand() * 40));
      if (!n) return null;
      w.res.food -= n;
      return {
        title: 'Disaster!',
        lines: [
          `The farmers in the county of ${eventName(w.gd, c)}`,
          'felt unhappy with',
          'our presence and burned our',
          'food storage!',
          `We've lost ${n} sacks of grain.`,
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const n = take(w.counties[c].army, 7, 1);
      if (!n) return null;
      return {
        title: 'Disaster!',
        lines: [
          'A Turkish agent has',
          `infiltrated the army of ${eventName(w.gd, c)}`,
          '! Before he was',
          'discovered and killed, he',
          `managed to damage ${n}`,
          'of our cannons.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const n = take(w.counties[c].army, 6, 1);
      if (!n) return null;
      return {
        title: 'Disaster!',
        lines: [
          'A Turkish agent has',
          `infiltrated the army of ${eventName(w.gd, c)}`,
          '! Before he was',
          'discovered and killed, he',
          `managed to damage ${n}`,
          'of our catapults.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const keep = castleOf(w, c);
      if (keep < 0) return null;
      take(w.counties[c].army, 0, 2 + Math.floor(w.rand() * 4));
      (w.counties[c].damage ??= {})[keep] = 1;
      return {
        title: 'Disaster!',
        lines: [
          'Some farmers, loyal to the',
          'sultan, managed to smuggle',
          `some explosives into the castle ${eventName(w.gd, c)}`,
          '! The godforsaken',
          'bums were all killed in the',
          'explosion, but sadly,',
          'our men followed them into',
          'death. Some parts of the castle',
          'wall were',
          'destroyed.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const b = (w.counties[c].bonus ??= {});
      b.gold =
        (b.gold ?? 0) -
        Math.max(2, Math.round(w.gd.counties[c].income.gold * 0.1));
      return {
        title: 'Bad news!',
        lines: [
          `The farmers in the county of ${eventName(w.gd, c)}`,
          'complains about',
          'their taxes. Due to their',
          'defiance, our income of the',
          'county has decreased.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const keep = castleOf(w, c);
      if (keep < 0) return null;
      const d = (w.counties[c].damage ??= {});
      d[keep] = d[keep] === 1 ? 2 : 1;
      return {
        title: 'Disaster!',
        lines: [
          `Some parts of a castle in ${eventName(w.gd, c)}`,
          'have collapsed,',
          'due to bad engineering.',
          'The responsible men will be',
          'punished!',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      if (!(w.counties[c].army[7] ?? 0)) return null;
      const g = 30 + Math.floor(w.rand() * 40);
      w.res.gold = Math.max(0, w.res.gold - g);
      return {
        title: 'Disaster!',
        lines: [
          'After a weeks constant raining',
          `in the county of ${eventName(w.gd, c)}`,
          'half of the gunpowder has been',
          'spoiled. To restore the losses,',
          `we must pay ${g}`,
          'gold.',
        ],
      };
    },
  },
  // good news
  {
    weight: 2,
    run: (w, c) => {
      const g = 40 + Math.floor(w.rand() * 120);
      w.res.gold += g;
      return {
        title: 'Blessed be the lord!',
        lines: [
          `In the county of ${eventName(w.gd, c)}`,
          "we've discovered a hidden",
          'treasure of the turks!',
          `${g} more gold now dwells`,
          'in our treasury!',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const n = 30 + Math.floor(w.rand() * 60);
      w.res.food += n;
      return {
        title: 'Blessed be the lord!',
        lines: [
          "We've discovered a hidden",
          'turkish storehouse in the',
          `county of ${eventName(w.gd, c)}`,
          `, with ${n}`,
          'grain!',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const a = w.counties[c].army;
      a[7] = (a[7] ?? 0) + 1;
      return {
        title: 'Blessed be the lord!',
        lines: [
          "We've found 1",
          'turkish',
          'cannons, hidden in the',
          `county of ${eventName(w.gd, c)}`,
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const a = w.counties[c].army;
      a[6] = (a[6] ?? 0) + 1;
      return {
        title: 'Blessed be the lord!',
        lines: [
          "We've found 1",
          'turkish',
          'catapults, hidden in the',
          `county of ${eventName(w.gd, c)}`,
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const b = (w.counties[c].bonus ??= {});
      b.material = (b.material ?? 0) + 3;
      return {
        title: 'Blessed be the Lord!',
        lines: [
          "We've discovered some iron",
          'possibilities in the county',
          `${eventName(w.gd, c)}`,
          '. This will no',
          'doubt increase the income',
          'of the building material of',
          'the county.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const a = w.counties[c].army;
      a[8] = (a[8] ?? 0) + 1;
      return {
        title: 'Blessed be the Lord!',
        lines: [
          'We have captured a Turkish',
          `spy in ${eventName(w.gd, c)}`,
          '. In exchange',
          'for his life, he has been forced',
          'to spy for us instead.',
        ],
      };
    },
  },
  {
    weight: 2,
    run: (w, c) => {
      const cs = w.counties[c];
      if ((cs.health ?? 1) >= 1) return null;
      cs.health = 1;
      return {
        title: 'Blessed be the Lord!',
        lines: [
          'Thanks to our army surgeons',
          `in the county of ${eventName(w.gd, c)}`,
          'all our soldiers stationed there,',
          'are now fully recovered from',
          'their injuries.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const cs = w.counties[c];
      if (cs.construction) return null;
      // a free tower beside the county's first building (placement checked by the council's map when the battle loads)
      const t = w.gd.styles.find((s) => s.kind === 1)!;
      const near = w.gd.buildings.find((b) => b.county === c);
      if (!near) return null;
      (cs.built ??= []).push({
        county: c,
        kind: 1,
        style: t.style,
        x: Math.max(1, near.x - 3),
        y: near.y,
        src: t.src,
      });
      return {
        title: 'Blessed be the Lord!',
        lines: [
          'Thanks to good planning in the',
          `county of ${eventName(w.gd, c)}`,
          ', our',
          'soldiers has constructed a',
          'tower. This will cost us',
          'nothing!',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const b = (w.counties[c].bonus ??= {});
      b.gold =
        (b.gold ?? 0) +
        Math.max(3, Math.round(w.gd.counties[c].income.gold * 0.15));
      return {
        title: 'Good news!',
        lines: [
          `The farmers in the county ${eventName(w.gd, c)}`,
          'feel safe and secure',
          'in our presence and they will',
          'do anything to please us!',
          'The income of the county is',
          'increased.',
        ],
      };
    },
  },
  {
    weight: 1,
    run: (w, c) => {
      const n = 3 + Math.floor(w.rand() * 6);
      const a = w.counties[c].army;
      a[0] = (a[0] ?? 0) + n;
      return {
        title: 'Blessed be the Lord!',
        lines: [
          `${n} soldiers, formerly under`,
          'the flag of sultan, have now',
          'joined with us in the county',
          eventName(w.gd, c),
        ],
      };
    },
  },
];

function castleOf(w: EventWorld, c: number) {
  return w.gd.buildings.findIndex((b) => b.county === c && b.kind >= 2) < 0
    ? -1
    : w.gd.buildings
        .filter((b) => b.county === c)
        .findIndex((b) => b.kind >= 2);
}

/** About one week in three something happens in one of our counties. */
export function weeklyEvent(w: EventWorld): Message | null {
  const ours = w.counties
    .map((c, i) => [c, i] as const)
    .filter(([c]) => c.owner === 'player')
    .map(([, i]) => i);
  if (!ours.length || w.rand() > 0.35) return null;
  const total = EVENTS.reduce((s, e) => s + e.weight, 0);
  for (let tries = 0; tries < 6; tries++) {
    let r = w.rand() * total;
    const e = EVENTS.find((x) => (r -= x.weight) < 0) ?? EVENTS[0];
    const m = e.run(w, pick(w.rand, ours));
    if (m) return m;
  }
  return null;
}
