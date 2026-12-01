import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CD_REPO,
  destinations,
  downloadArgs,
  readReleaseTag,
} from './fetch-cd';

describe('fetch-cd', () => {
  it('builds the gh download arguments', () => {
    expect(downloadArgs('v1', 'cd-en.zip', '/tmp/x')).toEqual([
      'release',
      'download',
      'v1',
      '-R',
      CD_REPO,
      '-p',
      'cd-en.zip',
      '-D',
      '/tmp/x',
      '--clobber',
    ]);
  });

  it('unzips the discs into .cd-en and .cd-nl and the videos into public/assets', () => {
    expect(destinations('/repo', {}).map((d) => d.dest)).toEqual([
      '/repo/.cd-en',
      '/repo/.cd-nl',
      '/repo/public/assets',
    ]);
  });

  it('lets DROTR_CD_DIR move only the primary disc', () => {
    expect(
      destinations('/repo', { DROTR_CD_DIR: '/elsewhere' }).map((d) => d.dest)
    ).toEqual(['/elsewhere', '/repo/.cd-nl', '/repo/public/assets']);
  });

  it('reads the release tag and rejects an empty file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drotr-tag-'));
    try {
      fs.writeFileSync(path.join(dir, '.cd-release'), 'v7\n');
      expect(readReleaseTag(dir)).toBe('v7');
      fs.writeFileSync(path.join(dir, '.cd-release'), '\n');
      expect(() => readReleaseTag(dir)).toThrow();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
