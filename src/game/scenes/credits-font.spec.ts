import { describe, expect, it } from 'vitest';

import { layoutGlyphs } from '~/engine/ui/glyph-font';

import {
  BLANK,
  CREDITS_FONT,
  creditsScroll,
  END_LINE,
  GLYPHS,
  glyphOf,
  lineY,
  TICK_MS,
} from './credits-font';

describe('glyphOf', () => {
  it('maps letters and digits to their slots', () => {
    expect(glyphOf('A')).toBe(1);
    expect(glyphOf('Z')).toBe(26);
    expect(glyphOf('a')).toBe(0x1e);
    expect(glyphOf('z')).toBe(0x37);
    expect(glyphOf('0')).toBe(0x3b);
    expect(glyphOf('9')).toBe(0x44);
  });

  it('maps punctuation and Swedish letters, and everything else to the blank', () => {
    expect(glyphOf('.')).toBe(0x4a);
    expect(glyphOf('Ö')).toBe(0x1d);
    expect(glyphOf('å')).toBe(0x38);
    expect(glyphOf(' ')).toBe(BLANK);
    expect(glyphOf('#')).toBe(BLANK);
  });
});

describe('GLYPHS', () => {
  it('packs the two strips under the picture', () => {
    expect(GLYPHS[1]).toEqual({ x: 0, y: 480, w: 12 });
    expect(GLYPHS[2]).toEqual({ x: 12, y: 480, w: 10 });
    expect(GLYPHS[0x1e]).toEqual({ x: 0, y: 502, w: 8 });
    // The last three slots follow an 8 px gap.
    expect(GLYPHS[0x4f].x).toBe(GLYPHS[0x4e].x + GLYPHS[0x4e].w + 8);
  });
});

describe('CREDITS_FONT', () => {
  it('advances a glyph width plus one, and draws nothing for spaces', () => {
    const { glyphs, width } = layoutGlyphs(CREDITS_FONT, 'Ab c');
    expect(glyphs.map((g) => g.x)).toEqual([0, 13, 13 + 9 + 11]);
    expect(width).toBe(13 + 9 + 11 + 9);
  });
});

describe('creditsScroll', () => {
  it('moves one pixel per tick and a line per 22 pixels', () => {
    expect(creditsScroll(0)).toEqual({ scroll: 0, first: 0, done: false });
    expect(creditsScroll(TICK_MS * 23)).toEqual({
      scroll: 23,
      first: 1,
      done: false,
    });
    expect(lineY(1, 23)).toBe(0x1e + 22 - 23);
  });

  it('ends once the first visible line reaches the end', () => {
    expect(creditsScroll(TICK_MS * 22 * END_LINE - 1).done).toBe(false);
    expect(creditsScroll(TICK_MS * 22 * END_LINE).done).toBe(true);
  });
});
