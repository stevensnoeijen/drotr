/**
 * `npm run strings`: extracts the game's text from DRACULA.EXE on every CD
 * found (or one, with `--lang`) into `assets/strings/<lang>.raw.json` and the
 * runtime catalog `src/game/i18n/<lang>.json`. See docs/STRINGS.md.
 *
 * Options:
 * - `--lang <code>`: only this edition (English is still read, as the
 *   reference every other edition is aligned against);
 * - `--cd <dir>`: where that edition's CD is (default `.cd-<code>/`);
 * - `--encoding <label>`: its codepage, e.g. `windows-1250` (default
 *   `windows-1252`).
 *
 * Environment: `DRACULA_CD_DIR`, the English CD (default `.cd-en/`, or `.cd/`).
 */
import fs from 'node:fs';
import path from 'node:path';

import { CATALOG_SPEC } from './catalog-spec';
import {
  editionSources,
  OVERRIDES,
  outputPaths,
  parseCliArgs,
  type EditionSource,
} from './cli';
import {
  extractEdition,
  readEdition,
  referenceOf,
  toJson,
  type Extraction,
} from './extract';

const root = path.resolve(import.meta.dirname, '../..');
const log = (message: string) => console.log(`strings: ${message}`);

const read = (source: EditionSource) =>
  readEdition({
    lang: source.lang,
    file: path.basename(source.exe),
    bytes: new Uint8Array(fs.readFileSync(source.exe)),
    encoding: source.encoding,
  });

function write(lang: string, extraction: Extraction) {
  const out = outputPaths(root, lang);
  for (const [file, value] of [
    [out.raw, extraction.raw],
    [out.catalog, extraction.json],
  ] as const) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, toJson(value));
  }
  const { sources, missing } = extraction.catalog;
  const count = (kind: string) =>
    [...sources.values()].filter((s) => s === kind).length;
  log(
    `${lang}: ${extraction.raw.strings.length} strings, ${sources.size} catalog entries` +
      ` (${count('reference') + count('aligned')} from the spec, ${count('override')} overrides,` +
      ` ${count('shape')} by shape) -> ${path.relative(root, out.catalog)}`
  );
  if (extraction.raw.resources.strings.length) {
    log(
      `${lang}: ${extraction.raw.resources.strings.length} strings in .rsrc string tables`
    );
  }
  if (missing.length) {
    log(
      `${lang}: no text for ${missing.length} keys (English is used): ${missing.join(', ')}`
    );
  }
}

try {
  const options = parseCliArgs(process.argv.slice(2));
  const { reference, targets } = editionSources(root, options);
  log(`reference ${reference.lang}: ${path.relative(root, reference.exe)}`);
  const ref = referenceOf(read(reference));
  if (!options.lang || options.lang === reference.lang) {
    write(reference.lang, extractEdition(CATALOG_SPEC, ref));
  }
  for (const target of targets) {
    log(`${target.lang}: ${path.relative(root, target.exe)}`);
    write(
      target.lang,
      extractEdition(CATALOG_SPEC, ref, {
        edition: read(target),
        overrides: OVERRIDES[target.lang],
      })
    );
  }
} catch (error) {
  console.error(
    `strings: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}
