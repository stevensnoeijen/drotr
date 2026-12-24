import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  CliError,
  editionSources,
  languageOfFolder,
  outputPaths,
  parseCliArgs,
} from './cli';

describe('parseCliArgs', () => {
  it('takes a language, its CD and its codepage', () => {
    expect(
      parseCliArgs([
        '--lang',
        'de',
        '--cd',
        '/cd',
        '--encoding',
        'windows-1250',
      ])
    ).toEqual({ lang: 'de', cd: '/cd', encoding: 'windows-1250' });
    expect(parseCliArgs([])).toEqual({});
  });

  it('rejects a CD or codepage without a language, a bad code and an unknown codepage', () => {
    expect(() => parseCliArgs(['--cd', '/cd'])).toThrow(CliError);
    expect(() => parseCliArgs(['--lang', 'Dutch'])).toThrow(CliError);
    expect(() =>
      parseCliArgs(['--lang', 'de', '--encoding', 'klingon'])
    ).toThrow(CliError);
    expect(() => parseCliArgs(['--what'])).toThrow();
  });
});

describe('editionSources', () => {
  let root: string;
  const touch = (relative: string) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '');
  };
  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'vlad-tepes-dracula-web-strings-'));
    touch('.cd-en/DRACULA.EXE');
    touch('.cd-nl/Dracula.exe');
    touch('.cd-de/README.TXT'); // no executable: skipped
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('extracts English and every other CD with an executable', () => {
    const { reference, targets } = editionSources(root, {}, {});
    expect(reference).toEqual({
      lang: 'en',
      exe: path.join(root, '.cd-en/DRACULA.EXE'),
      encoding: undefined,
    });
    expect(targets).toEqual([
      { lang: 'nl', exe: path.join(root, '.cd-nl/Dracula.exe') },
    ]);
  });

  it('extracts one language, from its own folder or --cd, still reading English', () => {
    touch('elsewhere/dracula.exe');
    const { reference, targets } = editionSources(
      root,
      {
        lang: 'fr',
        cd: path.join(root, 'elsewhere'),
        encoding: 'windows-1252',
      },
      {}
    );
    expect(reference.lang).toBe('en');
    expect(targets).toEqual([
      {
        lang: 'fr',
        exe: path.join(root, 'elsewhere/dracula.exe'),
        encoding: 'windows-1252',
      },
    ]);
    expect(editionSources(root, { lang: 'en' }, {}).targets).toEqual([]);
  });

  it('says what is missing', () => {
    expect(() => editionSources(root, { lang: 'de' }, {})).toThrow(
      /DRACULA.EXE not found/
    );
    expect(() => editionSources(root, { lang: 'it' }, {})).toThrow(
      /does not exist/
    );
    fs.rmSync(path.join(root, '.cd-en'), { recursive: true });
    expect(() => editionSources(root, {}, {})).toThrow(CliError);
  });

  it('honours DRACULA_CD_DIR for the English CD', () => {
    touch('english/DRACULA.EXE');
    const { reference } = editionSources(
      root,
      {},
      { DRACULA_CD_DIR: path.join(root, 'english') }
    );
    expect(reference.exe).toBe(path.join(root, 'english/DRACULA.EXE'));
  });
});

describe('paths', () => {
  it('reads the language from a CD folder name', () => {
    expect(languageOfFolder('/x/.cd-nl')).toBe('nl');
    expect(languageOfFolder('/x/.cd')).toBeUndefined();
  });

  it('writes the raw list and the catalog', () => {
    expect(outputPaths('/r', 'nl')).toEqual({
      raw: '/r/assets/strings/nl.raw.json',
      catalog: '/r/src/game/i18n/nl.json',
    });
  });
});
