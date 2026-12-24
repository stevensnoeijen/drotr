import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { cdDir, hasCdFile } from '../../src/test/cd-assets';
import { cdFolders } from './cd-folders';
import { buildAssets, MissingCdFileError } from './build-assets';

describe('buildAssets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vlad-tepes-dracula-web-assets-'));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it('names the missing file and how to provide the CD', () => {
    expect(() =>
      buildAssets({
        cds: { primary: path.join(tmp, 'no-cd'), others: [] },
        out: path.join(tmp, 'out-missing'),
      })
    ).toThrow(MissingCdFileError);
  });

  // Converts the real CD (without ffmpeg): only with the CD present.
  it.runIf(hasCdFile('DRACULA.EXE'))(
    'converts the CD into the assets the game loads',
    () => {
      const out = path.join(tmp, 'out');
      const result = buildAssets({
        cds: { primary: cdDir(), others: [] },
        out,
      });
      expect(result.sheets).toEqual(
        expect.arrayContaining(['battle', 'council', 'credits', 'menu'])
      );
      expect(result.maps).toContain('building.map');
      expect(result.maps).toHaveLength(13);
      expect(result.sounds).toBeGreaterThanOrEqual(93);
      const art = JSON.parse(
        fs.readFileSync(path.join(out, 'shared/art.json'), 'utf8')
      );
      expect(art.battle).toMatchObject({ width: 640, height: 9367, key: 37 });
      expect(art.battle.pages).toHaveLength(3);
      for (const file of [
        'gamedata.json',
        'unit-sprites.json',
        'sound-ids.json',
        'antqua.ttf',
        'battle-2.png',
        'maps/fagaras.map',
        'audio/council/00.wav',
        'cinema/cinema.json',
        'music/tracks.json',
      ]) {
        expect(fs.existsSync(path.join(out, 'shared', file)), file).toBe(true);
      }
      // One CD: everything is shared, nothing localized.
      expect(
        JSON.parse(fs.readFileSync(path.join(out, 'manifest.json'), 'utf8'))
      ).toEqual({ localized: {} });
      expect(
        JSON.parse(
          fs.readFileSync(path.join(out, 'shared/music/tracks.json'), 'utf8')
        )
      ).toEqual([]);
    },
    60_000
  );

  // The Dutch CD has Tirgo(1).map, a byte-identical copy of Tirgo.map.
  const nlCd = path.join(process.cwd(), '.cd-nl');
  it.runIf(hasCdFile('DRACULA.EXE') && fs.existsSync(nlCd))(
    'skips copies of a file in the same folder of a CD',
    () => {
      const result = buildAssets({
        cds: cdFolders(process.cwd()),
        out: path.join(tmp, 'out-all'),
      });
      expect(result.duplicates).toEqual([
        'nl COUNTIES/TIRGO(1).MAP (same as TIRGO.MAP)',
      ]);
      expect(result.maps).not.toContain('tirgo(1).map');
      expect(result.maps).toContain('tirgo.map');
    },
    60_000
  );
});
