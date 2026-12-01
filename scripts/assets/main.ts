/**
 * `npm run assets`: decodes the original CD data into `public/assets/`.
 *
 * Environment:
 * - `DROTR_CD_DIR`: the primary (English) CD, default `.cd-en/` (or `.cd/`); other releases
 *   are read from the `.cd-<lang>/` folders in the repository root;
 * - `DROTR_FFMPEG`: ffmpeg binary for the cinematics and music (default:
 *   `ffmpeg` on the PATH);
 * - `DROTR_MUSIC_DIR`: ripped CD audio tracks track02..track08.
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
if ('missing' in ffmpeg) {
  console.warn(`assets: ${ffmpeg.missing} Skipping cinematics and music.`);
}
const musicDir = process.env.DROTR_MUSIC_DIR;

try {
  const result = buildAssets({
    cds,
    out: path.join(root, 'public/assets'),
    ffmpeg: 'binary' in ffmpeg ? ffmpeg.binary : undefined,
    musicDir,
    log,
  });
  if (!result.tracks.length) {
    log(
      'no CD music (set DROTR_MUSIC_DIR to ripped track02..track08 files); ' +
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
