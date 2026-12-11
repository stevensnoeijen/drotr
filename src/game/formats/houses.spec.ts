import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { GameData } from '../data/gamedata';
import { HOUSES, housesOf } from './houses';
import { TILE_GRID } from './map';

const styles = (
  JSON.parse(
    readFileSync('public/assets/shared/gamedata.json', 'utf8')
  ) as GameData
).styles.filter((s) => s.kind >= 2);
const template = readFileSync('public/assets/shared/maps/building.map');
const roofTile = (x: number, y: number) =>
  template.readUInt32LE((TILE_GRID * TILE_GRID + x * TILE_GRID + y) * 4);

describe('HOUSES', () => {
  it('has the number of houses the EXE opens and closes per style', () => {
    const counts = (kind: number) =>
      [0, 1, 2, 3, 4, 5].map((style) => housesOf({ kind, style }).length);
    expect(counts(2)).toEqual([1, 2, 3, 1, 2, 3]);
    expect(counts(3)).toEqual([4, 7, 13, 4, 7, 13]);
    expect(housesOf({ kind: 1, style: 0 })).toEqual([]);
    expect(housesOf({ kind: 0, style: 3 })).toEqual([]);
  });

  it('has every roof of the template, and nothing but roofs', () => {
    // The columns at both sides and the bottom row are mostly ground.
    const roof = (
      [x, y]: readonly [number, number, ...number[]],
      [x0, y0, x1, y1]: readonly [number, number, number, number]
    ) => {
      const out: number[] = [];
      for (let i = x0 + 1; i < x1 - 1; i++)
        for (let j = y0; j < y1 - 1; j++) out.push(roofTile(x + i, y + j));
      return out;
    };
    // The roofs of the rectangles that come from the EXE, by size.
    const known = new Set<string>();
    const knownTiles = new Set<number>();
    for (const s of styles.filter((t) => t.kind === 3 || t.style < 3)) {
      for (const h of housesOf(s)) {
        const r = roof(s.src, h);
        known.add(`${h[2] - h[0]}:${r}`);
        r.forEach((t) => knownTiles.add(t));
      }
    }
    expect(known.size).toBe(6); // the game has six kinds of house

    for (const s of styles) {
      const houses = housesOf(s);
      for (const h of houses) {
        expect(known).toContain(`${h[2] - h[0]}:${roof(s.src, h)}`);
      }
      const [x0, y0, x1, y1] = s.src;
      for (let x = 0; x < x1 - x0; x++) {
        for (let y = 0; y < y1 - y0; y++) {
          if (!knownTiles.has(roofTile(x0 + x, y0 + y))) continue;
          expect(
            houses.some((h) => x >= h[0] && y >= h[1] && x < h[2] && y < h[3])
          ).toBe(true);
        }
      }
    }
  });

  it('keeps the houses of a castle apart', () => {
    for (const houses of Object.values(HOUSES).flatMap((k) =>
      Object.values(k!)
    )) {
      houses!.forEach((a, i) =>
        houses!.slice(i + 1).forEach((b) => {
          const apart =
            a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
          expect(apart).toBe(true);
        })
      );
    }
  });
});
