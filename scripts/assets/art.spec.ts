import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';

import { colourKeyIndex, convertArt, PAGE_HEIGHT } from './art';
import { buildPcx, greyscalePalette } from './pcx-fixture';

/** A greyscale palette with the cyan colour key at `key`. */
function keyedPalette(key: number): Uint8Array {
  const palette = greyscalePalette();
  palette.set([0, 251, 192], key * 3);
  return palette;
}

describe('colourKeyIndex', () => {
  it('finds the cyan sprite key wherever the palette puts it', () => {
    expect(colourKeyIndex(keyedPalette(37))).toBe(37);
    expect(colourKeyIndex(keyedPalette(11))).toBe(11);
  });

  it('reports a palette without a key', () => {
    expect(colourKeyIndex(greyscalePalette())).toBe(-1);
  });
});

describe('convertArt', () => {
  it('turns the colour key transparent and keeps every other pixel', () => {
    const art = convertArt(
      'menu',
      buildPcx({
        width: 2,
        height: 1,
        indices: [37, 200],
        palette: keyedPalette(37),
      })
    );
    expect(art.meta).toEqual({
      width: 2,
      height: 1,
      key: 37,
      pages: [{ name: 'menu-0.png', y: 0, height: 1 }],
    });
    const png = PNG.sync.read(art.pages[0].png);
    expect(Array.from(png.data)).toEqual([0, 251, 192, 0, 200, 200, 200, 255]);
  });

  it('splits a tall sheet into pages', () => {
    const height = PAGE_HEIGHT + 3;
    const art = convertArt(
      'battle',
      buildPcx({ width: 1, height, indices: new Uint8Array(height) })
    );
    expect(art.meta.pages).toEqual([
      { name: 'battle-0.png', y: 0, height: PAGE_HEIGHT },
      { name: 'battle-1.png', y: PAGE_HEIGHT, height: 3 },
    ]);
    expect(PNG.sync.read(art.pages[1].png).height).toBe(3);
  });
});
