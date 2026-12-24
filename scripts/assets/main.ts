/**
 * `npm run assets`: decodes the original CDs into the committed
 * `public/assets/` (see docs/ASSETS.md). A run replaces that folder as a
 * whole, so it needs ffmpeg for the cinematics.
 *
 * Environment:
 * - `DRACULA_CD_DIR`: the primary (English) CD, default `.cd-en/` (or `.cd/`);
 *   other language releases are read from the `.cd-<lang>/` folders in the
 *   repository root;
 * - `DRACULA_FFMPEG`: ffmpeg binary for the cinematics and music (default:
 *   `ffmpeg` on the PATH);
 * - `DRACULA_MUSIC_DIR`: ripped CD audio tracks track02..track08.
 */
import path from 'node:path';

import { buildAssets } from './build-assets';
import { cdFolders } from './cd-folders';
import { findFfmpeg } from './ffmpeg';

const root = path.resolve(import.meta.dirname, '../..');
const cds = cdFolders(root);
const ffmpeg = findFfmpeg();
const log = (message: string) => console.log(`assets: ${message}`);

log(
  `primary CD ${cds.primary}` +
    (cds.others.length ? `, other releases ${cds.others.join(', ')}` : '')
);
const musicDir = process.env.DRACULA_MUSIC_DIR;

try {
  if ('missing' in ffmpeg) throw new Error(ffmpeg.missing);
  const result = buildAssets({
    cds,
    out: path.join(root, 'public/assets'),
    ffmpeg: ffmpeg.binary,
    musicDir,
    log,
  });
  if (!result.tracks.length) {
    log(
      'no CD music (set DRACULA_MUSIC_DIR to ripped track02..track08 files); ' +
        'the game runs without music'
    );
  }
  log(
    `done: ${result.cinematics.length} cinematics besides the intro, ${result.tracks.length} music tracks`
  );
} catch (error) {
  console.error(
    `assets: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}
