import { afterEach, describe, expect, it, vi } from 'vitest';

import { ArtLibrary, rect } from './art-library';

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
