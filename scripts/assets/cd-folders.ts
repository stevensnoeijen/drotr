import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The original CDs, as docs/ASSETS.md lays them out: the primary (English)
 * disc is `.cd-en/`, or `.cd/` when there is no `.cd-en/`; `DRACULA_CD_DIR`
 * overrides where it is, and other language
 * releases live next to it in the repository root as `.cd-<lang>/`. Each
 * disc keeps its own file-name casing, so every lookup ignores case.
 */
export const CD_DIR_ENV_VAR = 'DRACULA_CD_DIR';

export interface CdFolders {
  primary: string;
  /** The `.cd-<lang>/` folders, alphabetically. */
  others: string[];
}

/** The CD folders for a checkout at `root`. */
export function cdFolders(
  root: string,
  env: NodeJS.ProcessEnv = process.env
): CdFolders {
  const english = path.join(root, '.cd-en');
  const primary = path.resolve(
    env[CD_DIR_ENV_VAR] ??
      (fs.existsSync(english) ? english : path.join(root, '.cd'))
  );
  const others = fs.existsSync(root)
    ? fs
        .readdirSync(root, { withFileTypes: true })
        .filter((d) => /^\.cd-[^/]+$/.test(d.name))
        .map((d) => path.join(root, d.name))
        // A folder or a symlink to one.
        .filter((d) => fs.statSync(d, { throwIfNoEntry: false })?.isDirectory())
        .filter((d) => d !== primary && d !== english)
        .sort()
    : [];
  return { primary, others };
}

/**
 * The real path of `relative` (e.g. `ART/BATTLE.ART`) under `dir`, matching
 * every path segment without regard to case, or undefined.
 */
export function findCaseInsensitive(
  dir: string,
  relative: string
): string | undefined {
  let current = dir;
  for (const segment of relative.split(/[\\/]/).filter(Boolean)) {
    if (!fs.existsSync(current) || !fs.statSync(current).isDirectory()) {
      return undefined;
    }
    const want = segment.toLowerCase();
    const match = fs
      .readdirSync(current)
      .find((name) => name.toLowerCase() === want);
    if (!match) return undefined;
    current = path.join(current, match);
  }
  return current;
}

/** A CD folder and the language of its release. */
export interface Cd {
  /** ISO 639-1 code: `en` for the primary disc, `<lang>` for `.cd-<lang>/`. */
  lang: string;
  dir: string;
}

/** The CDs with their languages, the primary (English) disc first. */
export function cdLanguages(folders: CdFolders): Cd[] {
  return [
    { lang: 'en', dir: folders.primary },
    ...folders.others.map((dir) => ({
      lang: path.basename(dir).replace(/^\.cd-/, ''),
      dir,
    })),
  ];
}

/**
 * The names (upper case) of the files directly in `relative` (e.g. `ART`) on
 * any of the CDs, sorted.
 */
export function listOnCds(cds: Cd[], relative: string): string[] {
  const names = new Set<string>();
  for (const cd of cds) {
    const dir = findCaseInsensitive(cd.dir, relative);
    if (!dir || !fs.statSync(dir).isDirectory()) continue;
    for (const name of fs.readdirSync(dir)) names.add(name.toUpperCase());
  }
  return [...names].sort();
}

/** A `(n)` copy suffix before the extension, as in `Tirgo(1).map`. */
const COPY_SUFFIX = /\(\d+\)(\.[^.]*)?$/;

/**
 * The files in `dir` that are byte-identical to another file there (copy
 * artifacts such as `Tirgo(1).map` next to `Tirgo.map`), by their upper-case
 * name, each with the upper-case name of the file kept instead. Of identical
 * files the one without a `(n)` suffix is kept, else the first in sorted
 * order, so the choice does not depend on the directory order.
 */
export function sameFolderDuplicates(dir: string): Map<string, string> {
  const byContent = new Map<string, string[]>();
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    if (!fs.statSync(file).isFile()) continue;
    const hash = createHash('sha256')
      .update(fs.readFileSync(file))
      .digest('hex');
    byContent.set(hash, [...(byContent.get(hash) ?? []), name.toUpperCase()]);
  }
  const duplicates = new Map<string, string>();
  for (const names of byContent.values()) {
    if (names.length < 2) continue;
    const [kept, ...copies] = names.sort(
      (a, b) =>
        Number(COPY_SUFFIX.test(a)) - Number(COPY_SUFFIX.test(b)) ||
        (a < b ? -1 : a > b ? 1 : 0)
    );
    for (const copy of copies) duplicates.set(copy, kept);
  }
  return duplicates;
}
