import type { GameData } from '../data/gamedata';
import { eventName } from './events';
import type { CountyState, Message } from './state';

/** What our spies in an enemy county have reported so far, in the order the EXE hands it out. */
export const INTEL_ORDER = ['resources', 'army', 'buildings', 'map'] as const;
const INTEL_TEXT = {
  resources: 'us resource information!',
  army: 'us army information!',
  buildings: 'us a building information!',
  map: 'us a detailed map of the',
};

/** Chance per spy per week of "A spy was caught!" (FUN_004493fc), 5% or 2% with the spy research. */
export const CAUGHT_PERCENT = 5;
export const CAUGHT_PERCENT_RESEARCHED = 2;

/** The intel level (0..4) a spy score reaches: <=5 none, 6-8 resources, 9-11 army, 12-14 buildings, >=15 map. */
export const targetLevel = (score: number) =>
  score <= 5 ? 0 : Math.min(4, Math.floor((score - 6) / 3) + 1);

export const intelLevel = (c: CountyState) =>
  INTEL_ORDER.filter((k) => c.intel?.[k]).length;

/**
 * Weekly spy work (FUN_004493fc) for every enemy county we hold spies in. Each spy has a small chance to be
 * caught, which only produces the message (no spy is lost; the spies are only all lost by the "decapitated"
 * event). The week's score is a d6 per spy (plus 3 per spy once the spy research is done); when it beats the
 * current intel level, the level rises by one step and the matching report is sent.
 */
export function weeklySpies(
  gd: GameData,
  counties: CountyState[],
  rand: () => number,
  researched = false
): Message[] {
  const messages: Message[] = [];
  const roll = (n: number) => Math.floor(rand() * n);
  counties.forEach((c, i) => {
    const spies = c.spies ?? 0;
    if (c.owner !== 'sultan' || spies <= 0) return;
    const caught = researched ? CAUGHT_PERCENT_RESEARCHED : CAUGHT_PERCENT;
    for (let s = 0; s < spies; s++)
      if (roll(100) < caught) {
        messages.push({
          title: 'A spy was caught!',
          lines: ["We've lost a spy in the", `province of ${eventName(gd, i)}`],
        });
        break;
      }
    let score = researched ? 3 * spies : 0;
    for (let s = 0; s < spies; s++) score += 1 + roll(6);
    const level = intelLevel(c);
    if (level >= targetLevel(score)) return;
    const next = INTEL_ORDER[level];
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
  });
  return messages;
}
