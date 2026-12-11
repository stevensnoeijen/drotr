/**
 * What `npm run strings` extracts and where it writes it: the argument
 * parsing and the CD lookup, apart from `main.ts` so they can be tested.
 */
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { cdFolders, findCaseInsensitive } from '../assets/cd-folders';
import type { Overrides } from './catalog';
import { REFERENCE_LANGUAGE } from './extract';
import { NL_OVERRIDES } from './overrides/nl';

/** Per-language overrides (see `catalog.ts`); a language without any is aligned only. */
export const OVERRIDES: Record<string, Overrides> = { nl: NL_OVERRIDES };

export const EXE_NAME = 'DRACULA.EXE';

/** Thrown for arguments or CD folders the extractor cannot work with. */
export class CliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CliError';
  }
}

export interface CliOptions {
  /** Only this language (default: every CD found). */
  lang?: string;
  /** The CD folder of `lang` (default: `.cd-<lang>/`, or the primary CD for English). */
  cd?: string;
  /** TextDecoder label of the `lang` edition's codepage (default Windows-1252). */
  encoding?: string;
}

export function parseCliArgs(argv: string[]): CliOptions {
  const { values } = parseArgs({
    args: argv,
    options: {
      lang: { type: 'string' },
      cd: { type: 'string' },
      encoding: { type: 'string' },
    },
    strict: true,
  });
  if ((values.cd || values.encoding) && !values.lang) {
    throw new CliError('--cd and --encoding need --lang');
  }
  if (values.lang && !/^[a-z]{2,3}$/.test(values.lang)) {
    throw new CliError(
      `--lang takes an ISO 639 code like "nl", not "${values.lang}"`
    );
  }
  if (values.encoding) {
    try {
      new TextDecoder(values.encoding);
    } catch {
      throw new CliError(`unknown --encoding "${values.encoding}"`);
    }
  }
  return values;
}

/** One edition to extract: its language, the executable and how to decode it. */
export interface EditionSource {
  lang: string;
  exe: string;
  encoding?: string;
}

/** The language a `.cd-<lang>` folder holds, by its name. */
export const languageOfFolder = (folder: string): string | undefined =>
  /^\.cd-([a-z]{2,3})$/.exec(path.basename(folder))?.[1];

/**
 * The reference (English) edition and the editions to extract, for a
 * checkout at `root`. English is always needed: every other edition is
 * aligned against it.
 *
 * @throws {CliError} when a CD or its executable is missing.
 */
export function editionSources(
  root: string,
  options: CliOptions,
  env: NodeJS.ProcessEnv = process.env
): { reference: EditionSource; targets: EditionSource[] } {
  const folders = cdFolders(root, env);
  const exeIn = (folder: string) => {
    if (!fs.existsSync(folder)) {
      throw new CliError(
        `${folder} does not exist. Copy the CD there (see docs/ASSETS.md) or pass --cd.`
      );
    }
    const exe = findCaseInsensitive(folder, EXE_NAME);
    if (!exe) throw new CliError(`${EXE_NAME} not found in ${folder}`);
    return exe;
  };
  const englishFolder =
    options.lang === REFERENCE_LANGUAGE && options.cd
      ? path.resolve(options.cd)
      : folders.primary;
  const reference: EditionSource = {
    lang: REFERENCE_LANGUAGE,
    exe: exeIn(englishFolder),
    encoding:
      options.lang === REFERENCE_LANGUAGE ? options.encoding : undefined,
  };
  if (options.lang === REFERENCE_LANGUAGE) return { reference, targets: [] };
  if (options.lang) {
    const folder = options.cd
      ? path.resolve(options.cd)
      : path.join(root, `.cd-${options.lang}`);
    return {
      reference,
      targets: [
        { lang: options.lang, exe: exeIn(folder), encoding: options.encoding },
      ],
    };
  }
  const targets = folders.others.flatMap((folder) => {
    const lang = languageOfFolder(folder);
    const exe = lang && findCaseInsensitive(folder, EXE_NAME);
    return lang && exe ? [{ lang, exe }] : [];
  });
  return { reference, targets };
}

/** Where the extractor writes a language's files, relative to the checkout. */
export const outputPaths = (root: string, lang: string) => ({
  raw: path.join(root, 'assets/strings', `${lang}.raw.json`),
  catalog: path.join(root, 'src/game/i18n', `${lang}.json`),
});
