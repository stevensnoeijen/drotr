/**
 * The committed extraction (`assets/strings/<lang>.raw.json`,
 * `src/game/i18n/<lang>.json`) must be exactly what `npm run strings` makes
 * of the CDs. The CDs are original game content and not committed, so this
 * runs only where they are (locally, with the CDs in `.cd-en/` and `.cd-<lang>/`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import { findCaseInsensitive } from '../assets/cd-folders';
import { cdDir } from '../../src/test/cd-assets';
import { CATALOG_SPEC } from './catalog-spec';
import { EXE_NAME, OVERRIDES, outputPaths } from './cli';
import {
  extractEdition,
  readEdition,
  referenceOf,
  toJson,
  type Reference,
} from './extract';

const root = path.resolve(import.meta.dirname, '../..');
const englishExe = findCaseInsensitive(cdDir(), EXE_NAME);
const dutchExe = findCaseInsensitive(path.join(root, '.cd-nl'), EXE_NAME);

const edition = (lang: string, exe: string) =>
  readEdition({
    lang,
    file: path.basename(exe),
    bytes: new Uint8Array(fs.readFileSync(exe)),
  });
const committed = (lang: string) => {
  const out = outputPaths(root, lang);
  return {
    raw: fs.readFileSync(out.raw, 'utf8'),
    catalog: fs.readFileSync(out.catalog, 'utf8'),
  };
};

describe.runIf(englishExe)('strings of the English CD', () => {
  let reference: Reference;
  beforeAll(() => {
    reference = referenceOf(edition('en', englishExe!));
  });

  it('match the committed raw list and catalog', () => {
    const e = extractEdition(CATALOG_SPEC, reference);
    const files = committed('en');
    expect(toJson(e.raw)).toBe(files.raw);
    expect(toJson(e.json)).toBe(files.catalog);
    expect(e.catalog.missing).toEqual([]);
  });

  it('hold the groups the research found', () => {
    const { raw } = extractEdition(CATALOG_SPEC, reference);
    const text = (group: string) =>
      raw.strings.filter((s) => s.group === group).map((s) => s.text);
    expect(text('ai-debug')).toContain('Shoot the gate');
    expect(text('cheats')).toContain('IAMIMMORTAL');
    expect(text('barks')).toContain("I'm gonna kick your ass!");
    expect(text('paths')).toContain('Counties\\Building.map');
    expect(text('events')).toContain('Prepare for battle!');
    expect(text('council')).toContain('Selects Cuerta de Arges');
    expect(raw.resources.types).toEqual(['icon', 'group-icon']);
  });

  it.runIf(dutchExe)('line the Dutch CD up against it', () => {
    const nl = extractEdition(CATALOG_SPEC, reference, {
      edition: edition('nl', dutchExe!),
      overrides: OVERRIDES.nl,
    });
    const files = committed('nl');
    expect(toJson(nl.raw)).toBe(files.raw);
    expect(toJson(nl.json)).toBe(files.catalog);
  });
});
