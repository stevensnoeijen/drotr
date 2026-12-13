import { afterEach, describe, expect, it, vi } from 'vitest';

import { ArtLibrary, BAND_ROWS, inBand, rect } from './art-library';

describe('rect', () => {
  it('turns edges (right and bottom exclusive) into a position and size', () => {
    expect(rect(0xf0, 0xe60, 0x10f, 0xfcd)).toEqual({
      x: 0xf0,
      y: 0xe60,
      w: 0x1f,
      h: 0x16d,
    });
  });
});

describe('ArtLibrary.load', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says which sheet is missing from the index', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify({})))) // empty index
    );
    await expect(
      ArtLibrary.load((f) => `/assets/${f}`, ['menu'])
    ).rejects.toThrow('art sheet "menu" is not in art.json');
  });
});

describe('inBand', () => {
  it('puts a rectangle inside one band relative to the band', () => {
    expect(inBand({ x: 3, y: BAND_ROWS + 10, w: 20, h: 30 })).toEqual({
      band: 1,
      local: { x: 3, y: 10, w: 20, h: 30 },
    });
  });

  it('keeps a rectangle that ends on the last row of a band', () => {
    expect(inBand({ x: 0, y: BAND_ROWS - 8, w: 8, h: 8 })?.band).toBe(0);
  });

  it('has no band for a rectangle across two of them', () => {
    expect(inBand({ x: 0, y: BAND_ROWS - 8, w: 8, h: 9 })).toBeUndefined();
  });
});
