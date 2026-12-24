/**
 * Converts the original CDs into the browser assets the game loads from
 * `public/assets/` (committed; see docs/ASSETS.md):
 *
 * - `art.json` + `<sheet>-<n>.png`: every ART/*.ART (PCX) as lossless RGBA
 *   pages, the per-palette colour key made transparent;
 * - `maps/*.map`: COUNTIES/*.MAP, copied as they are (the game decodes them);
 * - `antqua.ttf`: ART/ANTQUA.TTF, the font the EXE draws its text with;
 * - `audio/<dir>/<nn>.wav`: AUDIO/{BATTLE,COUNCIL,EXTRAS}/*.WG, which are
 *   plain RIFF WAV files;
 * - `gamedata.json`, `unit-sprites.json`, `sound-ids.json`: extracted from
 *   the English DRACULA.EXE (see `exe/`);
 * - `intro.webm` and `cinema/<name>.webm` + `cinema/cinema.json`: the
 *   Smacker cinematics, converted with ffmpeg;
 * - `music/trackNN.ogg` + `music/tracks.json`: ripped CD audio, if given;
 * - `manifest.json`: the outputs that differ per CD language.
 *
 * Every CD present is decoded: an output that comes out the same on every CD
 * that has its source is written once as `shared/<path>`, one that differs is
 * written per language as `<lang>/<path>` (see `LocalizedOutputs`); the paths
 * above are relative to those folders. A source
 * with the same bytes on several CDs is decoded only once.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { convertArt, type ConvertedArt } from './art';
import {
  cdLanguages,
  findCaseInsensitive,
  listOnCds,
  sameFolderDuplicates,
  type Cd,
  type CdFolders,
} from './cd-folders';
import { openDraculaExe } from './exe/dracula-exe';
import { IDENTITY_MAP, mapBuilds } from './exe/build-map';
import { extractGameData } from './exe/gamedata';
import { extractMenuLayout } from './exe/menu-layout';
import { parsePe } from './exe/pe';
import { extractSoundIds } from './exe/sound-ids';
import { extractUnitSprites } from './exe/unit-sprites';
import { cinemaArgs, musicArgs, runFfmpeg } from './ffmpeg';
import {
  jsonBytes,
  LocalizedOutputs,
  summarize,
  writePlan,
} from './localized-outputs';

const AUDIO_DIRS = ['BATTLE', 'COUNCIL', 'EXTRAS'] as const;

/**
 * Sounds taken from the English CD for every language. Battle/29 is the
 * catapult's shot (sound id 0x42, FUN_0045a520, the same in the Dutch EXE),
 * but the Dutch dub replaced the file with a spoken "Ja, sire".
 */
const ENGLISH_ONLY_AUDIO = new Set(['audio/battle/29.wav']);

/**
 * Cinematics by the index FUN_00423460 plays them with (Cinema\<Name>.cin):
 * 0 Intro, 1 Strong, 2 Tower, 3 Flag, 4 Hang, 5 End, 6 Logo. Some English
 * releases only ship the intro, so `.cd-en/` must hold all seven, as the
 * Dutch CD does; one missing from every CD is skipped.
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
        '(see docs/ASSETS.md) or set DRACULA_CD_DIR.'
    );
    this.name = 'MissingCdFileError';
  }
}

export interface BuildAssetsOptions {
  cds: CdFolders;
  /** Output folder, normally `public/assets`; replaced as a whole. */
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
  /** Output path to the languages with their own copy. */
  localized: Record<string, string[]>;
  /** Source files skipped as copies of another file in their folder, e.g. `nl COUNTIES/TIRGO(1).MAP`. */
  duplicates: string[];
}

/** One source file's distinct versions: its bytes and the CDs that have exactly those. */
interface SourceVersion {
  path: string;
  bytes: Buffer;
  langs: string[];
}

/**
 * The versions of `relative` across the CDs, grouped by identical bytes.
 * `skip` leaves out a CD's copy (a duplicate within its folder).
 */
function sourceVersions(
  cds: Cd[],
  relative: string,
  skip: (cd: Cd, file: string) => boolean
): SourceVersion[] {
  const versions = new Map<string, SourceVersion>();
  for (const cd of cds) {
    const found = findCaseInsensitive(cd.dir, relative);
    if (!found || !fs.statSync(found).isFile() || skip(cd, found)) continue;
    const bytes = fs.readFileSync(found);
    const hash = createHash('sha256').update(bytes).digest('hex');
    const version = versions.get(hash);
    if (version) version.langs.push(cd.lang);
    else versions.set(hash, { path: found, bytes, langs: [cd.lang] });
  }
  return [...versions.values()];
}

/** Runs ffmpeg into a temporary file and returns what it wrote. */
function ffmpegBytes(
  ffmpeg: string,
  args: (output: string) => string[],
  ext: string
): Buffer {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vlad-tepes-dracula-web-ffmpeg-'));
  try {
    const output = path.join(tmp, `out.${ext}`);
    runFfmpeg(ffmpeg, args(output));
    return fs.readFileSync(output);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function buildAssets(options: BuildAssetsOptions): BuildAssetsResult {
  const { out, ffmpeg, musicDir } = options;
  const log = options.log ?? (() => undefined);
  const cds = cdLanguages(options.cds);
  const primary = cds[0].dir;
  const need = (relative: string): string => {
    const found = findCaseInsensitive(primary, relative);
    if (!found) throw new MissingCdFileError(relative, primary);
    return found;
  };
  const outputs = new LocalizedOutputs();
  // Files byte-identical to another in the same folder of the same CD are
  // copy artifacts (the Dutch CD's Tirgo(1).map): skipped.
  const folderDuplicates = new Map<string, Map<string, string>>();
  const duplicates: string[] = [];
  const isDuplicate = (cd: Cd, file: string): boolean => {
    const dir = path.dirname(file);
    if (!folderDuplicates.has(dir))
      folderDuplicates.set(dir, sameFolderDuplicates(dir));
    const name = path.basename(file).toUpperCase();
    const kept = folderDuplicates.get(dir)!.get(name);
    if (!kept) return false;
    const folder = path.relative(cd.dir, dir).toUpperCase();
    duplicates.push(
      `${cd.lang} ${folder}/${name} (same as ${kept})`.replaceAll('\\', '/')
    );
    return true;
  };
  /** Adds the output of every distinct version of `relative` for the CDs that have it. */
  const perVersion = (
    relative: string,
    decode: (version: SourceVersion) => Iterable<[string, Buffer]>
  ) => {
    for (const version of sourceVersions(cds, relative, isDuplicate)) {
      for (const [file, bytes] of decode(version)) {
        for (const lang of version.langs) outputs.add(file, lang, bytes);
      }
    }
  };

  // Game data from the executable: the extractors read the English build's
  // addresses, so it comes from the primary disc only.
  const exe = openDraculaExe(
    new Uint8Array(fs.readFileSync(need('DRACULA.EXE')))
  );
  outputs.addShared('gamedata.json', jsonBytes(extractGameData(exe)));
  outputs.addShared('unit-sprites.json', jsonBytes(extractUnitSprites(exe)));
  const soundIds = extractSoundIds(exe);
  outputs.addShared('sound-ids.json', jsonBytes(soundIds));
  log('gamedata.json, unit-sprites.json and sound-ids.json from DRACULA.EXE');

  // Menu layout per language: each edition lays MENU.ART out its own way,
  // and its own DRACULA.EXE says where the pieces are.
  for (const cd of cds) {
    const file = findCaseInsensitive(cd.dir, 'DRACULA.EXE');
    if (!file) continue;
    const image =
      cd.lang === 'en'
        ? exe.image
        : parsePe(new Uint8Array(fs.readFileSync(file)));
    const map =
      image === exe.image ? IDENTITY_MAP : mapBuilds(exe.image, image);
    outputs.add(
      'menu-layout.json',
      cd.lang,
      jsonBytes(extractMenuLayout(image, map))
    );
  }
  log(`menu-layout.json from ${cds.map((cd) => cd.lang).join(', ')}`);

  // Art sheets. art.json is built per language (a release without a sheet
  // takes the primary disc's), so it is only localized if the sheets differ in size.
  need('ART');
  const metas = new Map<string, Map<string, ConvertedArt['meta']>>();
  for (const file of listOnCds(cds, 'ART')) {
    if (!/\.ART$/.test(file)) continue;
    const name = file.replace(/\.ART$/, '').toLowerCase();
    const byLang = new Map<string, ConvertedArt['meta']>();
    perVersion(`ART/${file}`, (version) => {
      const art = convertArt(name, new Uint8Array(version.bytes));
      for (const lang of version.langs) byLang.set(lang, art.meta);
      return art.pages.map((page) => [page.file, page.png]);
    });
    if (byLang.size) metas.set(name, byLang);
  }
  for (const cd of cds) {
    const index: Record<string, unknown> = {};
    for (const [name, byLang] of metas) {
      index[name] =
        byLang.get(cd.lang) ?? byLang.get('en') ?? [...byLang.values()][0];
    }
    outputs.add('art.json', cd.lang, jsonBytes(index));
  }
  need('ART/ANTQUA.TTF');
  perVersion('ART/ANTQUA.TTF', (v) => [['antqua.ttf', v.bytes]]);
  log(`art sheets: ${[...metas.keys()].join(', ')}`);

  // County maps and BUILDING.MAP.
  need('COUNTIES');
  const maps: string[] = [];
  for (const file of listOnCds(cds, 'COUNTIES')) {
    if (!/\.MAP$/.test(file)) continue;
    const name = file.toLowerCase();
    perVersion(`COUNTIES/${file}`, (v) => [[`maps/${name}`, v.bytes]]);
    if (outputs.has(`maps/${name}`)) maps.push(name);
  }
  log(`${maps.length} maps`);

  // Sound effects: the .WG files are RIFF WAV already.
  let sounds = 0;
  for (const dir of AUDIO_DIRS) {
    need(`AUDIO/${dir}`);
    for (const file of listOnCds(cds, `AUDIO/${dir}`)) {
      if (!/\.WG$/.test(file)) continue;
      const target = `audio/${dir.toLowerCase()}/${file.toLowerCase().replace(/\.wg$/, '.wav')}`;
      if (ENGLISH_ONLY_AUDIO.has(target))
        outputs.addShared(
          target,
          fs.readFileSync(need(`AUDIO/${dir}/${file}`))
        );
      else perVersion(`AUDIO/${dir}/${file}`, (v) => [[target, v.bytes]]);
      if (outputs.has(target)) sounds++;
    }
  }
  log(`${sounds} sound effects (${soundIds.length} have sound ids)`);

  // Cinematics, from every CD that has them.
  const cinematics: string[] = [];
  if (ffmpeg) {
    for (const name of CINEMATICS) {
      const id = name.toLowerCase();
      const target = id === 'intro' ? 'intro.webm' : `cinema/${id}.webm`;
      perVersion(`CINEMA/${name}.CIN`, (version) => {
        log(`converting ${name}.cin (${version.langs.join(', ')})`);
        return [
          [
            target,
            ffmpegBytes(ffmpeg, (o) => cinemaArgs(version.path, o), 'webm'),
          ],
        ];
      });
      if (!outputs.has(target))
        log(`${name}.cin is on none of the CDs: skipped`);
      else if (id !== 'intro') cinematics.push(id);
    }
  }
  outputs.addShared('cinema/cinema.json', jsonBytes(cinematics));

  // Music: ripped CD audio tracks, if provided.
  const ripped =
    musicDir && fs.existsSync(musicDir) ? fs.readdirSync(musicDir).sort() : [];
  const tracks: number[] = [];
  for (const t of MUSIC_TRACKS) {
    const name = `track${String(t).padStart(2, '0')}`;
    const src = ripped.find((f) => f.toLowerCase().startsWith(name));
    if (!src || !ffmpeg) continue;
    log(`converting ${src}`);
    outputs.addShared(
      `music/${name}.ogg`,
      ffmpegBytes(ffmpeg, (o) => musicArgs(path.join(musicDir!, src), o), 'ogg')
    );
    tracks.push(t);
  }
  outputs.addShared('music/tracks.json', jsonBytes(tracks));

  const plan = outputs.plan();
  writePlan(out, plan);
  for (const line of summarize(plan)) log(line);
  if (duplicates.length)
    log(`skipped duplicates (${duplicates.length}): ${duplicates.join(', ')}`);

  return {
    sheets: [...metas.keys()],
    maps,
    sounds,
    cinematics,
    tracks,
    localized: plan.manifest.localized,
    duplicates,
  };
}
