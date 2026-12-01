import { describe, expect, it } from 'vitest';

import { layoutGlyphs, type GlyphFont } from './glyph-font';

const font: GlyphFont = {
  height: 22,
  gap: 1,
  glyph: (ch) =>
    ch === ' '
      ? { x: 100, y: 0, w: 10, ink: false }
      : { x: ch.charCodeAt(0), y: 0, w: ch === 'i' ? 3 : 8, ink: true },
};

describe('layoutGlyphs', () => {
  it('advances by each width plus the gap and skips ink for blanks', () => {
    const { glyphs, width } = layoutGlyphs(font, 'ai b');
    expect(glyphs.map((g) => g.x)).toEqual([0, 9, 24]);
    expect(width).toBe(9 + 4 + 11 + 9);
  });

  it('lays out an empty line as nothing', () => {
    expect(layoutGlyphs(font, '')).toEqual({ glyphs: [], width: 0 });
  });
});
