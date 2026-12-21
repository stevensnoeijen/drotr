import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ArtLibrary,
  extrudedBlits,
  PAD,
  ShelfPacker,
  rect,
} from './art-library';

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

describe('ShelfPacker', () => {
  it('lays rectangles side by side with a pad around each', () => {
    const p = new ShelfPacker(100);
    expect(p.place(10, 10)).toEqual({ page: 0, x: PAD, y: PAD });
    expect(p.place(10, 8)).toEqual({ page: 0, x: 12 + PAD, y: PAD });
  });

  it('starts a new shelf under the tallest rectangle when the row is full', () => {
    const p = new ShelfPacker(30);
    p.place(10, 10);
    p.place(10, 5);
    expect(p.place(10, 4)).toEqual({ page: 0, x: PAD, y: 12 + PAD });
  });

  it('starts a new shelf for a rectangle taller than the row', () => {
    const p = new ShelfPacker(100);
    p.place(10, 4);
    expect(p.place(10, 20)).toEqual({ page: 0, x: PAD, y: 6 + PAD });
  });

  it('opens a new page when the last is full', () => {
    const p = new ShelfPacker(20);
    p.place(16, 16);
    expect(p.place(16, 16)).toEqual({ page: 1, x: PAD, y: PAD });
    expect(p.pageCount).toBe(2);
  });

  it('has no place for a rectangle that can never fit with its pad', () => {
    expect(new ShelfPacker(20).place(19, 5)).toBeUndefined();
  });
});

describe('extrudedBlits', () => {
  const r = { x: 50, y: 60, w: 4, h: 3 };
  const blits = extrudedBlits(r, 10, 20);

  it('copies the rectangle itself to its place', () => {
    expect(blits[0]).toEqual({ src: r, dst: { x: 10, y: 20, w: 4, h: 3 } });
  });

  it('repeats each edge row and column into the pad around it', () => {
    // top edge row to the row above
    expect(blits).toContainEqual({
      src: { x: 50, y: 60, w: 4, h: 1 },
      dst: { x: 10, y: 19, w: 4, h: 1 },
    });
    // right edge column to the column beside it
    expect(blits).toContainEqual({
      src: { x: 53, y: 60, w: 1, h: 3 },
      dst: { x: 14, y: 20, w: 1, h: 3 },
    });
  });

  it('fills the corners from the corner pixels', () => {
    expect(blits).toContainEqual({
      src: { x: 53, y: 62, w: 1, h: 1 },
      dst: { x: 14, y: 23, w: 1, h: 1 },
    });
    expect(blits).toHaveLength(9);
  });
});
