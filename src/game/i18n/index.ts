/**
 * The game's text, in the player's language, through i18next.
 *
 * The catalogs (`<lang>.json` next to this file) are generated from each
 * language edition's DRACULA.EXE by `npm run strings` (see docs/STRINGS.md),
 * with the same keys in every language. English is bundled and initialised
 * on import, so `t()` works anywhere, also outside React and in tests; any
 * other catalog is loaded when its language is chosen. A key a catalog lacks
 * falls back to English.
 *
 * Adding a language takes only its `<lang>.json` here: every catalog in this
 * folder is picked up by the glob below.
 */
import i18next from 'i18next';
import resourcesToBackend from 'i18next-resources-to-backend';
import { initReactI18next } from 'react-i18next';

import en from './en.json';

export const DEFAULT_LANGUAGE = 'en';

/** The catalogs besides English, loaded on demand. */
const catalogs = import.meta.glob<{ default: object }>([
  './*.json',
  '!./en.json',
]);
const catalogPath = (lang: string) => `./${lang}.json`;

/** Every language there is a catalog for, English first. */
export const LANGUAGES: readonly string[] = [
  DEFAULT_LANGUAGE,
  ...Object.keys(catalogs)
    .map((p) => /^\.\/([a-z]{2,3})\.json$/.exec(p)?.[1])
    .filter((l): l is string => !!l)
    .sort(),
];

export const isLanguage = (lang: string | null | undefined): lang is string =>
  !!lang && LANGUAGES.includes(lang);

void i18next
  .use(
    resourcesToBackend(async (lang: string) => {
      const load = catalogs[catalogPath(lang)];
      return load ? (await load()).default : undefined;
    })
  )
  .use(initReactI18next)
  .init({
    lng: DEFAULT_LANGUAGE,
    fallbackLng: DEFAULT_LANGUAGE,
    resources: { [DEFAULT_LANGUAGE]: { translation: en } },
    partialBundledLanguages: true,
    // English is bundled: ready as soon as this module is imported.
    initAsync: false,
    // The text goes to canvases and React text nodes, never to HTML.
    interpolation: { escapeValue: false },
    returnNull: false,
  });

export const i18n = i18next;
export const t = i18next.t;

/** `?lang=<code>` on the page URL, if there is a catalog for it. */
export function languageFromUrl(search = location.search): string | undefined {
  const lang = new URLSearchParams(search).get('lang');
  return isLanguage(lang) ? lang : undefined;
}

const KEY = 'drotr:lang';

/** The language the player picked last time, if any. */
export function storedLanguage(
  storage: Storage = localStorage
): string | undefined {
  try {
    const lang = storage.getItem(KEY);
    return isLanguage(lang) ? lang : undefined;
  } catch {
    return undefined;
  }
}

/** The language to start in: `?lang=`, else the player's last pick, else English. */
export const initialLanguage = (
  search = location.search,
  storage: Storage = localStorage
): string =>
  languageFromUrl(search) ?? storedLanguage(storage) ?? DEFAULT_LANGUAGE;

/**
 * Switches the game's text to `lang`, loading its catalog first. With
 * `remember`, the choice also applies next time (the player picked it);
 * a `?lang=` in the URL is not remembered.
 */
export async function setLanguage(
  lang: string,
  { remember = false, storage = localStorage as Storage } = {}
): Promise<void> {
  const next = isLanguage(lang) ? lang : DEFAULT_LANGUAGE;
  await i18next.changeLanguage(next);
  if (remember) {
    try {
      storage.setItem(KEY, next);
    } catch {
      // Storage unavailable: the choice holds for this session only.
    }
  }
}

/** The language the game shows now. */
export const currentLanguage = (): string =>
  isLanguage(i18next.resolvedLanguage)
    ? i18next.resolvedLanguage
    : DEFAULT_LANGUAGE;

/** A language's own name for itself, e.g. "Nederlands" for `nl`. */
export function languageName(lang: string): string {
  try {
    const name = new Intl.DisplayNames([lang], { type: 'language' }).of(lang);
    return name ? name[0].toLocaleUpperCase(lang) + name.slice(1) : lang;
  } catch {
    return lang;
  }
}

/** County map ids (`gamedata.json`'s `map`), the keys of `counties.*`. */
export type CountyId = keyof typeof en.counties;

/** A county's name as the game's texts spell it (TIRGO is "Tirgoviste"), by its map id. */
export const countyName = (map: string): string =>
  t(`counties.${map as CountyId}`);
