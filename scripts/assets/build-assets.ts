/**
 * Converts the original CD data into the browser assets the game loads from
 * `public/assets/` (never committed, see docs/ASSETS.md):
 *
 * - `art.json` + `<sheet>-<n>.png`: every ART/*.ART (PCX) as lossless RGBA
 *   pages, the per-palette colour key made transparent;
 * - `maps/*.map`: COUNTIES/*.MAP, copied as they are (the game decodes them);
 * - `antqua.ttf`: ART/ANTQUA.TTF, the font the EXE draws its text with;
 * - `audio/<dir>/<nn>.wav`: AUDIO/{BATTLE,COUNCIL,EXTRAS}/*.WG, which are
 *   plain RIFF WAV files;
 * - `gamedata.json`, `unit-sprites.json`, `sound-ids.json`: extracted from
 *   DRACULA.EXE (see `exe/`);
 * - `intro.webm` and `cinema/<name>.webm` + `cinema/cinema.json`: the
 *   Smacker cinematics, converted with ffmpeg;
 * - `music/trackNN.ogg` + `music/tracks.json`: ripped CD audio, if given.
 */
import fs from 'node:fs';
import path from 'node:path';

import { convertArt } from './art';
import { findCaseInsensitive, findOnCds, type CdFolders } from './cd-folders';
import { openDraculaExe } from './exe/dracula-exe';
import { extractGameData } from './exe/gamedata';
import { extractSoundIds } from './exe/sound-ids';
import { extractUnitSprites } from './exe/unit-sprites';
import { cinemaArgs, musicArgs, runFfmpeg } from './ffmpeg';

/** Folder of the .ART sheets; every sheet in it is converted. */
const ART_DIR = 'ART';
const AUDIO_DIRS = ['BATTLE', 'COUNCIL', 'EXTRAS'] as const;

/**
 * Cinematics by the index FUN_00423460 plays them with (Cinema\<Name>.cin):
 * 0 Intro, 1 Strong, 2 Tower, 3 Flag, 4 Hang, 5 End, 6 Logo. The English CD
 * only ships the intro; the Dutch one has all seven.
 */
export const CINEMATICS = [
  'Intro',
  'Strong',
  'Tower',
  'Flag',
  'Hang',
  'End',
  'Logo',
] as const;

/**
 * Music was CD audio (MCI "play cdaudio from N to N+1"), tracks 2..8; it is
 * not in any data copy and has to be ripped (as trackNN.<ext>).
 */
const MUSIC_TRACKS = [2, 3, 4, 5, 6, 7, 8];

/** Thrown when a file the game needs is not on the CD. */
export class MissingCdFileError extends Error {
  constructor(relative: string, folder: string) {
    super(
      `${relative} not found in ${folder}. Copy the original CD there ` +
        '(see docs/ASSETS.md) or set DROTR_CD_DIR.'
    );
    this.name = 'MissingCdFileError';
  }
}

export interface BuildAssetsOptions {
  cds: CdFolders;
  /** Output folder, normally `public/assets`. */
  out: string;
  /** ffmpeg binary; without it cinematics and music are skipped. */
  ffmpeg?: string;
  /** Folder with ripped CD audio tracks (track02..track08, any format ffmpeg reads). */
  musicDir?: string;
  log?: (message: string) => void;
}

/** What a build produced, for the summary and the tests. */
export interface BuildAssetsResult {
  sheets: string[];
  maps: string[];
  sounds: number;
  cinematics: string[];
  tracks: number[];
}

const writeJson = (file: string, value: unknown) =>
  fs.writeFileSync(file, JSON.stringify(value, null, 1) + '\n');

export function buildAssets(options: BuildAssetsOptions): BuildAssetsResult {
  const { cds, out, ffmpeg, musicDir } = options;
  const log = options.log ?? (() => undefined);
  const primary = cds.primary;
  const need = (relative: string): string => {
    const found = findCaseInsensitive(primary, relative);
    if (!found) throw new MissingCdFileError(relative, primary);
    return found;
  };
  fs.mkdirSync(path.join(out, 'maps'), { recursive: true });

  // Game data from the executable.
  const exe = openDraculaExe(
    new Uint8Array(fs.readFileSync(need('DRACULA.EXE')))
  );
  writeJson(path.join(out, 'gamedata.json'), extractGameData(exe));
  writeJson(path.join(out, 'unit-sprites.json'), extractUnitSprites(exe));
  const soundIds = extractSoundIds(exe);
  writeJson(path.join(out, 'sound-ids.json'), soundIds);
  log('gamedata.json, unit-sprites.json and sound-ids.json from DRACULA.EXE');

  // Art sheets.
  const artDir = need(ART_DIR);
  const index: Record<string, unknown> = {};
  for (const file of fs.readdirSync(artDir).sort()) {
    if (!/\.art$/i.test(file)) continue;
    const name = file.replace(/\.art$/i, '').toLowerCase();
    const art = convertArt(
      name,
      new Uint8Array(fs.readFileSync(path.join(artDir, file)))
    );
    for (const page of art.pages)
      fs.writeFileSync(path.join(out, page.file), page.png);
    index[name] = art.meta;
  }
  writeJson(path.join(out, 'art.json'), index);
  fs.copyFileSync(need('ART/ANTQUA.TTF'), path.join(out, 'antqua.ttf'));
  log(`art sheets: ${Object.keys(index).join(', ')}`);

  // County maps and BUILDING.MAP.
  const countyDir = need('COUNTIES');
  const maps: string[] = [];
  for (const file of fs.readdirSync(countyDir).sort()) {
    if (!/\.map$/i.test(file)) continue;
    const name = file.toLowerCase();
    fs.copyFileSync(path.join(countyDir, file), path.join(out, 'maps', name));
    maps.push(name);
  }
  log(`${maps.length} maps`);

  // Sound effects: the .WG files are RIFF WAV already.
  let sounds = 0;
  for (const dir of AUDIO_DIRS) {
    const src = need(`AUDIO/${dir}`);
    const dst = path.join(out, 'audio', dir.toLowerCase());
    fs.mkdirSync(dst, { recursive: true });
    for (const file of fs.readdirSync(src)) {
      if (!/\.wg$/i.test(file)) continue;
      fs.copyFileSync(
        path.join(src, file),
        path.join(dst, file.toLowerCase().replace(/\.wg$/, '.wav'))
      );
      sounds++;
    }
  }
  log(`${sounds} sound effects (${soundIds.length} have sound ids)`);

  // Cinematics, from the primary CD or else another release.
  const cinemaOut = path.join(out, 'cinema');
  fs.mkdirSync(cinemaOut, { recursive: true });
  const cinematics: string[] = [];
  for (const name of CINEMATICS) {
    const id = name.toLowerCase();
    const target =
      id === 'intro'
        ? path.join(out, 'intro.webm')
        : path.join(cinemaOut, `${id}.webm`);
    const source = findOnCds(cds, `CINEMA/${name}.CIN`);
    if (!fs.existsSync(target) && source && ffmpeg) {
      log(`converting ${name}.cin from ${source.folder}`);
      runFfmpeg(ffmpeg, cinemaArgs(source.path, target));
    } else if (!source) {
      log(`${name}.cin is on none of the CDs: skipped`);
    }
    if (fs.existsSync(target) && id !== 'intro') cinematics.push(id);
  }
  writeJson(path.join(cinemaOut, 'cinema.json'), cinematics);

  // Music: ripped CD audio tracks, if provided.
  const musicOut = path.join(out, 'music');
  fs.mkdirSync(musicOut, { recursive: true });
  const ripped =
    musicDir && fs.existsSync(musicDir) ? fs.readdirSync(musicDir) : [];
  const tracks: number[] = [];
  for (const t of MUSIC_TRACKS) {
    const name = `track${String(t).padStart(2, '0')}`;
    const target = path.join(musicOut, `${name}.ogg`);
    const src = ripped.find((f) => f.toLowerCase().startsWith(name));
    if (src && ffmpeg && !fs.existsSync(target)) {
      runFfmpeg(ffmpeg, musicArgs(path.join(musicDir!, src), target));
    }
    if (fs.existsSync(target)) tracks.push(t);
  }
  writeJson(path.join(musicOut, 'tracks.json'), tracks);

  return { sheets: Object.keys(index), maps, sounds, cinematics, tracks };
}
