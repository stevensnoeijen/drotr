import { describe, expect, it } from 'vitest';

import { containRect, Playlist } from './video-player';

describe('containRect', () => {
  it('fills a box of the same shape', () => {
    expect(containRect(320, 240, 640, 480)).toEqual({
      x: 0,
      y: 0,
      w: 640,
      h: 480,
    });
  });

  it('letterboxes a wider picture', () => {
    expect(containRect(640, 360, 640, 480)).toEqual({
      x: 0,
      y: 60,
      w: 640,
      h: 360,
    });
  });

  it('fills the box while the size is unknown', () => {
    expect(containRect(0, 0, 640, 480)).toEqual({ x: 0, y: 0, w: 640, h: 480 });
  });
});

describe('Playlist', () => {
  it('walks the list and reports the end', () => {
    const p = new Playlist(['logo', 'intro']);
    expect(p.current).toBe('logo');
    expect(p.advance()).toBe(true);
    expect(p.current).toBe('intro');
    expect(p.advance()).toBe(false);
    expect(p.done).toBe(true);
    expect(p.advance()).toBe(false);
    expect(p.index).toBe(2);
  });

  it('is done at once when empty', () => {
    expect(new Playlist([]).done).toBe(true);
  });
});
