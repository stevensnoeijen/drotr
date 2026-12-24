import { describe, expect, it } from 'vitest';

import { cinemaArgs, findFfmpeg } from './ffmpeg';

describe('findFfmpeg', () => {
  it('uses DRACULA_FFMPEG when it runs', () => {
    expect(
      findFfmpeg({ DRACULA_FFMPEG: '/opt/ffmpeg' }, (b) => b === '/opt/ffmpeg')
    ).toEqual({ binary: '/opt/ffmpeg' });
  });

  it('says so when DRACULA_FFMPEG does not run, rather than falling back', () => {
    const found = findFfmpeg({ DRACULA_FFMPEG: '/nope' }, () => false);
    expect(found).toEqual({
      missing: 'DRACULA_FFMPEG=/nope does not run as ffmpeg.',
    });
  });

  it('falls back to ffmpeg on the PATH', () => {
    expect(findFfmpeg({}, (b) => b === 'ffmpeg')).toEqual({ binary: 'ffmpeg' });
  });

  it('explains how to provide ffmpeg when there is none', () => {
    const found = findFfmpeg({}, () => false);
    expect('missing' in found && found.missing).toMatch(/DRACULA_FFMPEG/);
  });
});

describe('cinemaArgs', () => {
  it('doubles the Smacker lines to 640x480 and writes VP9/Opus WebM', () => {
    const args = cinemaArgs('in.cin', 'out.webm');
    expect(args.slice(3, 5)).toEqual(['-i', 'in.cin']);
    expect(args).toContain('scale=640:480:flags=neighbor');
    expect(args).toContain('libvpx-vp9');
    expect(args.at(-1)).toBe('out.webm');
  });

  it('writes the same bytes on every run', () => {
    const args = cinemaArgs('in.cin', 'out.webm');
    const fflags = args.indexOf('-fflags');
    expect(args[fflags + 1]).toBe('+bitexact');
    // An output option: before the output, after the input.
    expect(fflags).toBeGreaterThan(args.indexOf('-i'));
  });
});
