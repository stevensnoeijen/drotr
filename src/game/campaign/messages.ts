import type { GameData } from '../data/gamedata';
import type en from '../i18n/en.json';
import { countyName, t } from '../i18n';
import type { Message, PendingBattle } from './state';

/** The event messages of the catalog (`events.*`), each a title and a text. */
export type EventKey = keyof typeof en.events;

/** A county's name as the event texts spell it, by county id. */
export const eventCounty = (gd: GameData, county: number): string =>
  countyName(gd.counties[county].map);

/**
 * An event message in the current language: its title, and its text split
 * into the lines of the scroll, with `values` (a county name, a number)
 * spliced in where the original splices them.
 */
export function eventMessage(
  key: EventKey,
  values: Record<string, string | number> = {}
): Message {
  return {
    title: t(`events.${key}.title`),
    lines: t(`events.${key}.text`, values).split('\n'),
  };
}

/**
 * The scroll shown before a pending battle starts (FUN_004333ae ids 0 and 1): "Prepare for battle!" when we march on
 * the county, "We're under attack!" when someone marches on ours. Its Next arrow starts the battle.
 */
export const battleMessage = (gd: GameData, b: PendingBattle): Message =>
  eventMessage(b.attacker === 'player' ? 'battlePrepare' : 'underAttack', {
    county: eventCounty(gd, b.county),
  });
