import { describe, expect, it } from 'vitest';

import { rect } from '~/engine/assets/art-library';
import {
  hourglassSand,
  hourglassSandParts,
  minimapBuilding,
  previewRect,
} from './building-art';

const at = { x: 20, y: 30 };

describe('minimapBuilding', () => {
  it('marks bridges the way they span the river, red as they stand and yellow when lit', () => {
    const upright = minimapBuilding({ kind: 0, style: 19, ...at }, false);
    expect(upright).toEqual({ src: rect(0x100, 0xcc5, 0x103, 0xcce), ...at });
    const flat = minimapBuilding({ kind: 0, style: 20, ...at }, true);
    expect(flat).toEqual({ src: rect(0x10f, 0xcc5, 0x118, 0xcc8), ...at });
  });

  it('puts a tower mark 2 left and 1 above its tile', () => {
    const tower = minimapBuilding({ kind: 1, style: 2, ...at }, false);
    expect([tower.x, tower.y]).toEqual([18, 29]);
  });

  it('draws a castle as large as it is in tiles, plain or lit', () => {
    for (const lit of [false, true]) {
      const { src } = minimapBuilding({ kind: 3, style: 5, ...at }, lit);
      expect([src.w, src.h]).toEqual([49, 48]);
    }
  });
});

describe('previewRect', () => {
  it('finds the pictures in the first column and the last three in the second', () => {
    expect(previewRect(0, 0)).toEqual(rect(0x232, 0x61b, 0x280, 0x669));
    expect(previewRect(3, 2)).toEqual(
      rect(0x232, 0x61b + 9 * 78, 0x280, 0x61b + 10 * 78)
    );
    expect(previewRect(3, 3)).toEqual(rect(0x1e4, 0x83d, 0x232, 0x88b));
  });
});

describe('hourglass', () => {
  it('lets the sand run down by the share of the weeks done, in 5 steps (FUN_00434a3d)', () => {
    expect(hourglassSand(0, 8)).toBe(0);
    expect(hourglassSand(3, 8)).toBe(1);
    expect(hourglassSand(4, 8)).toBe(2);
    expect(hourglassSand(7, 8)).toBe(4);
    expect(hourglassSand(8, 8)).toBe(5);
  });

  it('draws the sand left on top and the sand that fell below', () => {
    const [top, bottom] = hourglassSandParts(4, 8);
    expect(top).toEqual({ src: rect(0x210, 0x692 + 2, 0x221, 0x699), y: 11 });
    expect(bottom).toEqual({
      src: rect(0x210, 0x6a3 - 2, 0x221, 0x6a3),
      y: 24,
    });
  });
  it('leaves out the empty bottom heap of a job ordered this week', () => {
    expect(hourglassSandParts(0, 3)).toEqual([
      { src: rect(0x210, 0x692, 0x221, 0x699), y: 9 },
    ]);
  });
});
