import { afterEach, describe, expect, it } from 'vitest';

import nl from './nl.json';
import {
  countyName,
  currentLanguage,
  i18n,
  initialLanguage,
  languageFromUrl,
  languageName,
  LANGUAGES,
  setLanguage,
  storedLanguage,
  t,
} from '.';

/** An in-memory Storage. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (k) => items.get(k) ?? null,
    key: (i) => [...items.keys()][i] ?? null,
    removeItem: (k) => void items.delete(k),
    setItem: (k, v) => void items.set(k, v),
  };
}

describe('i18n', () => {
  afterEach(() => setLanguage('en'));

  it('is ready in English on import', () => {
    expect(currentLanguage()).toBe('en');
    expect(t('council.tabs.training')).toBe('Selects training');
  });

  it('types its keys by the English catalog', () => {
    // @ts-expect-error -- not a catalog key, which the typecheck must reject
    expect(t('council.noSuchKey')).toBe('council.noSuchKey');
  });

  it('knows every catalog in its folder', () => {
    expect(LANGUAGES).toEqual(['en', 'nl']);
  });

  it('fills in the values of a stitched message', () => {
    expect(
      t('events.storehouseFire.text', { county: 'Sibiu', count: 12 })
    ).toBe(
      "The storehouses of Sibiu\nhave been ravaged by fire.\nWe've lost 12 sacks of our\ngrain!"
    );
    expect(countyName('tirgo')).toBe('Tirgoviste');
  });

  it('loads another language on demand and falls back to English per key', async () => {
    await setLanguage('nl');
    expect(currentLanguage()).toBe('nl');
    expect(t('council.tabs.training')).toBe('Selecteer training');
    // The Dutch edition has no "Shows quickhelp." tooltip.
    expect('quickHelp' in nl.battle).toBe(false);
    expect(t('battle.quickHelp')).toBe('Shows quickhelp.');
    expect(i18n.getResourceBundle('nl', 'translation')).toBeTruthy();
  });

  it('falls back to English for a language without a catalog', async () => {
    await setLanguage('xx');
    expect(currentLanguage()).toBe('en');
  });
});

describe('choosing the language', () => {
  it('reads ?lang= when there is a catalog for it', () => {
    expect(languageFromUrl('?lang=nl')).toBe('nl');
    expect(languageFromUrl('?screen=menu&lang=nl')).toBe('nl');
    expect(languageFromUrl('?lang=xx')).toBeUndefined();
    expect(languageFromUrl('')).toBeUndefined();
  });

  it('prefers ?lang=, then the last pick, then English', () => {
    const storage = memoryStorage();
    expect(initialLanguage('', storage)).toBe('en');
    storage.setItem('drotr:lang', 'nl');
    expect(storedLanguage(storage)).toBe('nl');
    expect(initialLanguage('', storage)).toBe('nl');
    expect(initialLanguage('?lang=en', storage)).toBe('en');
    storage.setItem('drotr:lang', 'klingon');
    expect(initialLanguage('', storage)).toBe('en');
  });

  it('remembers a language only when the player picked it', async () => {
    const storage = memoryStorage();
    await setLanguage('nl', { storage });
    expect(storedLanguage(storage)).toBeUndefined();
    await setLanguage('nl', { remember: true, storage });
    expect(storedLanguage(storage)).toBe('nl');
    await setLanguage('en');
  });

  it('names a language in that language', () => {
    expect(languageName('nl')).toBe('Nederlands');
    expect(languageName('en')).toBe('English');
  });
});
