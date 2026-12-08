import type { GameData } from '../data/gamedata';
import type en from '../i18n/en.json';
import { countyName, t } from '../i18n';
import type { Message } from './state';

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
