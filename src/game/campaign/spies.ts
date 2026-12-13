import type { GameData } from '../data/gamedata';
import { ALL_KNOWN } from './known-land';
import { eventCounty, eventMessage } from './messages';
import type { CountyState, Message } from './state';

/** What our spies in an enemy county have reported so far, in the order the EXE hands it out. */
export const INTEL_ORDER = ['resources', 'army', 'buildings', 'map'] as const;
/** The "Scouts reporting!" message per report. */
const INTEL_MESSAGE = {
  resources: 'scoutsResources',
  army: 'scoutsArmy',
  buildings: 'scoutsBuildings',
  map: 'scoutsMap',
} as const;

/** Chance per spy per week of "A spy was caught!" (FUN_004493fc), 5% or 2% at armament 5 (the spy upgrade 0x7a1468). */
export const CAUGHT_PERCENT = 5;
export const CAUGHT_PERCENT_RESEARCHED = 2;

/** The intel level (0..4) a spy score reaches: <=5 none, 6-8 resources, 9-11 army, 12-14 buildings, >=15 map. */
export const targetLevel = (score: number) =>
  score <= 5 ? 0 : Math.min(4, Math.floor((score - 6) / 3) + 1);

export const intelLevel = (c: CountyState) =>
  INTEL_ORDER.filter((k) => c.intel?.[k]).length;

/**
 * Weekly spy work (FUN_004493fc) for every enemy county we hold spies in. Each spy has a small chance to be
 * caught, which queues the message; the spy is lost once the message is clicked away (`loseCaughtSpy`). The
 * week's score is a d6 per spy (plus 3 per spy at armament 5, `researched`); when it beats the current intel
 * level, the level rises by one step and the matching report is sent. The map report
 * (the step from 3 to 4) sets the county's battle fog to all known land.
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
          ...eventMessage('spyCaught', { county: eventCounty(gd, i) }),
          spyCaught: i,
        });
        break;
      }
    let score = researched ? 3 * spies : 0;
    for (let s = 0; s < spies; s++) score += 1 + roll(6);
    const level = intelLevel(c);
    if (level >= targetLevel(score)) return;
    const next = INTEL_ORDER[level];
    (c.intel ??= {})[next] = true;
    // the map report makes the whole county known land in its battles
    if (next === 'map') c.fog = ALL_KNOWN;
    messages.push(
      eventMessage(INTEL_MESSAGE[next], { county: eventCounty(gd, i) })
    );
  });
  return messages;
}

/**
 * The effect of the "A spy was caught!" message when it is clicked away (FUN_00433d9b calls FUN_00433747): the
 * county's spy count goes down by one, and losing the last spy takes the reports back to none.
 */
export function loseCaughtSpy(counties: CountyState[], county: number) {
  const c = counties[county];
  const spies = Math.max(0, (c.spies ?? 0) - 1);
  return counties.map((x, i) =>
    i !== county ? x : { ...c, spies, intel: spies ? c.intel : undefined }
  );
}
