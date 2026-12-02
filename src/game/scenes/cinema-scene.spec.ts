import { describe, expect, it } from 'vitest';

import { cinemaFile, playable } from './cinema-scene';

describe('playable', () => {
  it('keeps the films this release has, and always the intro, in order', () => {
    expect(playable(['logo', 'intro', 'tower'], ['tower'])).toEqual([
      'intro',
      'tower',
    ]);
    expect(playable(['end'], [])).toEqual([]);
  });
});

describe('cinemaFile', () => {
  it('finds the intro at the top and the rest under cinema/', () => {
    expect(cinemaFile('intro')).toMatch(/\/assets\/intro\.webm$/);
    expect(cinemaFile('tower')).toMatch(/\/assets\/cinema\/tower\.webm$/);
  });
});
