import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';

import type { MenuLayout } from '../../../src/game/data/menu-layout';
import { cdDir } from '../../../src/test/cd-assets';
import { findCaseInsensitive } from '../cd-folders';
import { IDENTITY_MAP, mapBuilds } from './build-map';
import { extractMenuLayout } from './menu-layout';
import { parsePe, type PeImage } from './pe';

const root = path.resolve(import.meta.dirname, '../../..');
const englishExe = findCaseInsensitive(cdDir(), 'DRACULA.EXE');
const dutchExe = findCaseInsensitive(path.join(root, '.cd-nl'), 'DRACULA.EXE');
const read = (file: string) => parsePe(new Uint8Array(fs.readFileSync(file)));

// The executables are original game content: these run only with the CDs.
describe.runIf(englishExe)('extractMenuLayout from the English build', () => {
  let layout: MenuLayout;
  beforeAll(() => {
    layout = extractMenuLayout(read(englishExe!), IDENTITY_MAP);
  });

  it('reads the menu items, cursor and dialogs', () => {
    expect(layout.items[0]).toEqual({
      x: 128,
      y: 164,
      hover: [0, 480, 121, 518],
      pressed: [194, 480, 315, 518],
    });
    expect(layout.items[1].disabled).toEqual([388, 518, 509, 556]);
    expect(layout.cursor).toEqual([0x13b, 0x1e0, 0x161, 0x206]);
    expect(layout.engage).toEqual({
      panel: [0, 1744, 225, 1903],
      choices: [
        { x: 42, y: 18, hover: [226, 1744, 368, 1780] },
        { x: 42, y: 61, hover: [226, 1781, 368, 1817] },
        { x: 42, y: 99, hover: [226, 1818, 368, 1854] },
      ],
    });
  });

  it('reads the Options and Load/Save panels', () => {
    expect(layout.options.panel).toEqual([0, 0x2e4, 0x280, 0x4c4]);
    expect(layout.options.ok).toEqual({
      normal: [0x70, 0x38a, 0xd9, 0x3ba],
      hover: [0x1fd, 0x1e0, 0x266, 0x210],
    });
    expect(layout.options.defaults.hover).toEqual([0x1fd, 0x272, 0x266, 0x2a2]);
    expect(layout.options.knob).toEqual([0x1fd, 0x242, 0x21a, 0x24e]);
    expect(layout.options.knobPressed).toEqual([0x21b, 0x242, 0x22c, 0x24c]);
    expect(layout.loadSave.panel).toEqual([0, 0x4c4, 0x280, 0x6a4]);
    expect(layout.loadSave.cancel).toEqual(layout.options.cancel);
    expect(layout.loadSave.saveTitle).toEqual([0x1fd, 0x2a3, 0x27e, 0x2e5]);
  });
});

describe.runIf(englishExe && dutchExe)(
  'extractMenuLayout from the Dutch build',
  () => {
    let layout: MenuLayout;
    beforeAll(() => {
      const english: PeImage = read(englishExe!);
      const dutch = read(dutchExe!);
      layout = extractMenuLayout(dutch, mapBuilds(english, dutch));
    });

    it('finds its own MENU.ART layout', () => {
      expect(layout.items[0].hover).toEqual([0, 480, 200, 515]);
      expect(layout.cursor).toEqual([400, 480, 438, 518]);
      expect(layout.options.ok.hover).toEqual([0x1b7, 0x1e0, 0x220, 0x210]);
      expect(layout.options.knob).toEqual([0x221, 0x1e0, 0x23f, 0x1eb]);
      expect(layout.loadSave.saveTitle).toEqual([0xe4, 0x733, 0x1a2, 0x772]);
      expect(layout.engage.choices[2]).toMatchObject({ x: 16, y: 97 });
    });
  }
);
