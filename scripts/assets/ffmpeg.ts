import { spawnSync } from 'node:child_process';

/** Path of the ffmpeg binary to convert cinematics and music with. */
export const FFMPEG_ENV_VAR = 'DRACULA_FFMPEG';

/** Whether `binary` runs as ffmpeg. */
export type ProbeFfmpeg = (binary: string) => boolean;

const probe: ProbeFfmpeg = (binary) =>
  spawnSync(binary, ['-version'], { stdio: 'ignore' }).status === 0;

/** The ffmpeg to use, or why there is none. */
export type FfmpegLookup = { binary: string } | { missing: string };

/**
 * Finds ffmpeg: `DRACULA_FFMPEG` if set (it must work), else `ffmpeg` on the
 * PATH; `missing` says how to get one when there is none.
 */
export function findFfmpeg(
  env: NodeJS.ProcessEnv = process.env,
  canRun: ProbeFfmpeg = probe
): FfmpegLookup {
  const configured = env[FFMPEG_ENV_VAR];
  if (configured) {
    return canRun(configured)
      ? { binary: configured }
      : {
          missing: `${FFMPEG_ENV_VAR}=${configured} does not run as ffmpeg.`,
        };
  }
  if (canRun('ffmpeg')) return { binary: 'ffmpeg' };
  return {
    missing:
      `ffmpeg not found: install it or set ${FFMPEG_ENV_VAR} to an ffmpeg ` +
      'binary (e.g. a static build); it converts the cinematics and music.',
  };
}

/**
 * Output options that make ffmpeg write the same bytes on every run: no
 * random stream ids or serial numbers, no encoder version or metadata.
 */
const BITEXACT = [
  '-map_metadata',
  '-1',
  '-fflags',
  '+bitexact',
  '-flags:v',
  '+bitexact',
  '-flags:a',
  '+bitexact',
];

/** Converts a Smacker cinematic (640x240, line-doubled) to a 640x480 WebM. */
export const cinemaArgs = (input: string, output: string): string[] => [
  '-y',
  '-loglevel',
  'error',
  '-i',
  input,
  '-vf',
  'scale=640:480:flags=neighbor',
  '-c:v',
  'libvpx-vp9',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '30',
  '-b:v',
  '0',
  '-c:a',
  'libopus',
  '-b:a',
  '64k',
  ...BITEXACT,
  output,
];

/** Converts a ripped CD audio track to Ogg Vorbis. */
export const musicArgs = (input: string, output: string): string[] => [
  '-y',
  '-loglevel',
  'error',
  '-i',
  input,
  '-c:a',
  'libvorbis',
  '-q:a',
  '5',
  ...BITEXACT,
  output,
];

/** Runs ffmpeg, throwing with its exit status if it fails. */
export function runFfmpeg(binary: string, args: string[]): void {
  const result = spawnSync(binary, args, { stdio: 'inherit' });
  if (result.status !== 0) {
    throw new Error(
      `ffmpeg ${args.join(' ')} failed (${result.error?.message ?? `exit ${result.status}`})`
    );
  }
}
