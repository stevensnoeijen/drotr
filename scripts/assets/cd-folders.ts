import fs from 'node:fs';
import path from 'node:path';

/**
 * The original CDs, as docs/ASSETS.md lays them out: the primary (English)
 * disc is `.cd-en/`, or `.cd/` when there is no `.cd-en/`; `DROTR_CD_DIR`
 * overrides where it is, and other language
 * releases live next to it in the repository root as `.cd-<lang>/`. Each
 * disc keeps its own file-name casing, so every lookup ignores case.
 */
export const CD_DIR_ENV_VAR = 'DROTR_CD_DIR';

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
        .filter((d) => d.isDirectory() && /^\.cd-[^/]+$/.test(d.name))
        .map((d) => path.join(root, d.name))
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

/** Where a file was found: its path and the CD folder it came from. */
export interface FoundFile {
  path: string;
  folder: string;
}

/** Looks for `relative` on the primary CD first, then on the other releases in order. */
export function findOnCds(
  folders: CdFolders,
  relative: string
): FoundFile | undefined {
  for (const folder of [folders.primary, ...folders.others]) {
    const found = findCaseInsensitive(folder, relative);
    if (found) return { path: found, folder };
  }
  return undefined;
}
