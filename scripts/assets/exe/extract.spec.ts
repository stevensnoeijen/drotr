import { beforeAll, describe, expect, it } from 'vitest';

import { hasCdFile, readCdFile } from '../../../src/test/cd-assets';
import {
  DraculaExeError,
  openDraculaExe,
  type DraculaExe,
} from './dracula-exe';
import type { GameData } from '../../../src/game/data/gamedata';
import { COUNTY_NAMES, extractGameData } from './gamedata';
import { extractSoundIds } from './sound-ids';
import { extractUnitSprites } from './unit-sprites';

describe('openDraculaExe', () => {
  it('refuses an executable it has no addresses for', () => {
    expect(() => openDraculaExe(new Uint8Array(64))).toThrow(DraculaExeError);
  });
});

// The real executable is original game content: these run only with the CD.
describe.runIf(hasCdFile('DRACULA.EXE'))('extraction from DRACULA.EXE', () => {
  let exe: DraculaExe;
  let gd: GameData;
  beforeAll(() => {
    exe = openDraculaExe(readCdFile('DRACULA.EXE'));
    gd = extractGameData(exe);
  });

  it('finds every county with its map piece, income and neighbours', () => {
    expect(gd.counties.map((c) => c.name)).toEqual([...COUNTY_NAMES]);
    const fagaras = gd.counties[3];
    expect(fagaras.piece).toEqual({ dx: 78, dy: 0, y: 663, w: 97, h: 68 });
    expect(fagaras.income).toEqual({
      gold: 20,
      material: 10,
      men: 2,
      food: 35,
    });
    expect(fagaras.neighbours).toEqual([1, 2, 9]);
    expect(fagaras.entries['2']).toEqual([254, 174]);
    expect(fagaras.camps).toHaveLength(5);
    expect(fagaras.campClasses).toEqual([2, 1, 2, 0]);
    expect(gd.counties[8].campClasses).toEqual([0, 6, 0, 1]);
    for (const c of gd.counties)
      expect(c.campClasses.reduce((a, b) => a + b, 0)).toBe(c.camps.length);
    for (const c of gd.counties) {
      for (const n of c.neighbours)
        expect(gd.counties[n].neighbours).toContain(c.id);
    }
  });

  it('takes the neighbours from the 40 council arrows only (FUN_00425186)', () => {
    const pairs = gd.counties.flatMap((c) =>
      c.neighbours.map((n) => `${c.id},${n}`)
    );
    expect(pairs.sort()).toEqual(
      gd.arrows.map((a) => `${a.from},${a.to}`).sort()
    );
    // The entry table's stray entry into Giurgiu from Braila has no arrow.
    expect(gd.counties[4].entries['0']).toEqual([10, 242]);
    expect(gd.counties[0].neighbours).toEqual([1, 5, 10]);
    expect(gd.counties[4].neighbours).toEqual([6, 7, 10]);
  });

  it('reads the placements, architectures and arrows', () => {
    expect(gd.buildings).toHaveLength(87);
    expect(gd.buildings[0]).toEqual({
      county: 1,
      kind: 2,
      style: 0,
      x: 79,
      y: 21,
      src: [0, 0, 11, 11],
    });
    expect(gd.styles).toHaveLength(57);
    expect(gd.arrows).toHaveLength(40);
    // Fagaras: four wooden bridge pieces across the river, seven small fortifications
    expect(gd.sites[3][0][22]).toEqual([
      [53, 98],
      [25, 53],
      [28, 43],
      [55, 16],
    ]);
    expect(gd.sites[3][2][0]).toHaveLength(7);
    // every building of a new game stands on a site
    for (const b of gd.buildings)
      expect(gd.sites[b.county][b.kind][b.style]).toContainEqual([b.x, b.y]);
    expect(gd.arrows[0]).toEqual({ from: 0, to: 1, x: 509, y: 80, dir: 7 });
  });

  it('reads the unit tables, calendar and texts', () => {
    expect(gd.startYear).toBe(1456);
    for (const table of Object.values(gd.units)) expect(table).toHaveLength(9);
    expect(gd.text.help).toHaveLength(153);
    expect(gd.text.help[1]).toBe('Click on a soldier to select him.');
    expect(gd.text.events).toHaveLength(713);
    expect(gd.text.credits).toHaveLength(0xc2);
  });

  it('reads defence from 0x492440 and speed from 0x4924d0', () => {
    // swordsman, crossbowman, knight, juggernaut, catapult, cannon
    const of = (table: number[][]) => [0, 1, 3, 5, 6, 7].map((k) => table[k]);
    expect(of(gd.units.defence)).toEqual([
      [5, 6],
      [2, 3],
      [7, 8],
      [3, 4],
      [5, 5],
      [5, 5],
    ]);
    expect(of(gd.units.speed)).toEqual([
      [2, 2],
      [2, 2],
      [4, 4],
      [2, 2],
      [1, 1],
      [1, 1],
    ]);
  });

  it("reads the Sultan's garrison targets", () => {
    expect(gd.sultan.garrisonTarget).toEqual([
      300, 130, 70, 180, 220, 300, 400, 300, 1500, 90, 250, 200,
    ]);
  });

  it('reads the unit sprite layout', () => {
    const sprites = extractUnitSprites(exe);
    expect(sprites.map((t) => t.type)).toEqual([
      0, 1, 3, 4, 5, 6, 7, 9, 10, 11,
    ]);
    expect(sprites[0]).toEqual({
      type: 0,
      size: 32,
      offset: 6,
      states: [
        {
          frames: 8,
          base: [
            [0, 4160],
            [0, 6208],
            [0, 0],
          ],
        },
        {
          frames: 12,
          base: [
            [256, 4160],
            [256, 6208],
            [0, 0],
          ],
        },
        {
          frames: 4,
          base: [
            [0, 4416],
            [384, 7744],
            [0, 0],
          ],
        },
      ],
    });
  });

  it('lists the 93 sounds in load order', () => {
    const ids = extractSoundIds(exe);
    expect(ids).toHaveLength(93);
    expect(ids.slice(13, 16)).toEqual([
      'Council/13',
      'Council/16',
      'Council/17',
    ]);
    expect(ids[0x39]).toMatch(/^Battle\//);
  });
});
