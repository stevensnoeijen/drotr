import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

import type {
  PrecacheFile,
  PrecacheList,
} from '../../src/engine/offline/protocol';

/** The service worker's own file, which the browser keeps itself. */
export const WORKER_FILE = 'sw.js';

/** Every file under `dir`, as sorted paths with forward slashes. */
function filesIn(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) =>
      path
        .relative(dir, path.join(e.parentPath, e.name))
        .split(path.sep)
        .join('/')
    )
    .sort();
}

/**
 * Lists the files of the build in `outDir` for the service worker. The files
 * that come from the decoded assets in `assetsDir` are the assets; the rest is
 * the app shell. (The build also writes its scripts to `assets/`, and
 * `manifest.json` in there only names the localized files, so neither says
 * which is which.)
 */
export function precacheList(outDir: string, assetsDir: string): PrecacheList {
  const decoded = new Set(filesIn(assetsDir).map((f) => `assets/${f}`));
  const list: PrecacheList = { shell: [], assets: [] };
  for (const file of filesIn(outDir)) {
    if (file === WORKER_FILE) continue;
    const bytes = fs.readFileSync(path.join(outDir, file));
    const entry: PrecacheFile = {
      path: file,
      integrity: `sha256-${createHash('sha256').update(bytes).digest('base64')}`,
      size: bytes.length,
    };
    list[decoded.has(file) ? 'assets' : 'shell'].push(entry);
  }
  return list;
}
