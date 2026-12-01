import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Private repo holding the zipped original CDs as release assets. */
export const CD_REPO = 'stevensnoeijen/vlad-tepes-dracula-cd';

/**
 * One zipped archive of the release and the folder it unzips into, relative to
 * the repo root: the two discs, plus the cinematics already converted to WebM
 * (`npm run assets` skips ffmpeg for videos that exist, which is slow).
 */
export interface CdArchive {
  asset: string;
  folder: string;
}

export const CD_ARCHIVES: CdArchive[] = [
  { asset: 'cd-en.zip', folder: '.cd-en' },
  { asset: 'cd-nl.zip', folder: '.cd-nl' },
  { asset: 'videos.zip', folder: 'public/assets' },
];

/** The release tag, from `.cd-release` (the one place to bump it). */
export function readReleaseTag(root: string): string {
  const tag = fs.readFileSync(path.join(root, '.cd-release'), 'utf8').trim();
  if (!tag) throw new Error('.cd-release is empty');
  return tag;
}

/** The `gh` arguments that download `asset` of release `tag` into `dir`. */
export function downloadArgs(
  tag: string,
  asset: string,
  dir: string
): string[] {
  return [
    'release',
    'download',
    tag,
    '-R',
    CD_REPO,
    '-p',
    asset,
    '-D',
    dir,
    '--clobber',
  ];
}

/** Where each disc unzips; `DROTR_CD_DIR` moves the primary one. */
export function destinations(
  root: string,
  env: NodeJS.ProcessEnv = process.env
): { archive: CdArchive; dest: string }[] {
  return CD_ARCHIVES.map((archive) => ({
    archive,
    dest:
      archive.folder === '.cd-en' && env.DROTR_CD_DIR
        ? path.resolve(env.DROTR_CD_DIR)
        : path.join(root, archive.folder),
  }));
}

function run(command: string, args: string[]): void {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args[0]} failed (${result.error?.message ?? `exit ${result.status}`})`
    );
  }
}

/** Downloads the CD release with the user's `gh` auth and unzips it. */
export function fetchCds(root: string): void {
  const tag = readReleaseTag(root);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'drotr-cd-'));
  try {
    for (const { archive, dest } of destinations(root)) {
      console.log(`assets:fetch ${archive.asset} (${tag}) -> ${dest}`);
      run('gh', downloadArgs(tag, archive.asset, tmp));
      fs.mkdirSync(dest, { recursive: true });
      run('unzip', ['-q', '-o', path.join(tmp, archive.asset), '-d', dest]);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
