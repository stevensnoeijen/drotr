import type { Glyph, GlyphFont } from '~/engine/ui/glyph-font';

/**
 * The credits' bitmap font, stored under the CREDITS.ART picture
 * (FUN_0041a7a0 mode 1): glyphs 1..29 at y 480 and 30..81 at y 502, 22 px
 * high, widths at 0x46b918, one pixel between glyphs.
 */
export const LINE_H = 22;
const WIDTHS = [
  255, 12, 10, 13, 14, 13, 9, 13, 14, 5, 5, 14, 9, 21, 12, 14, 14, 13, 13, 10,
  15, 12, 14, 17, 13, 12, 14, 12, 12, 14, 8, 8, 8, 8, 7, 7, 8, 9, 3, 4, 8, 6,
  13, 9, 8, 9, 9, 8, 7, 9, 8, 8, 11, 11, 8, 9, 8, 8, 8, 11, 5, 9, 9, 11, 9, 9,
  10, 9, 9, 3, 4, 5, 8, 3, 3, 3, 7, 3, 4, 6, 255, 10,
];

/** Glyph source rects by slot, laid out like FUN_0041a7a0 mode 1. */
export const GLYPHS: { x: number; y: number; w: number }[] = (() => {
  const g: { x: number; y: number; w: number }[] = [];
  let x = 0;
  for (let i = 1; i < 0x1e; i++) {
    g[i] = { x, y: 480, w: WIDTHS[i] };
    x += WIDTHS[i];
  }
  x = 0;
  for (let i = 0x1e; i < 0x4f; i++) {
    g[i] = { x, y: 480 + LINE_H, w: WIDTHS[i] };
    x += WIDTHS[i];
  }
  x += 8;
  for (let i = 0x4f; i < 0x52; i++) {
    g[i] = { x, y: 480 + LINE_H, w: WIDTHS[i] };
    x += WIDTHS[i];
  }
  return g;
})();

/** The slot the space and unknown characters fall back to. */
export const BLANK = 0x51;

/** Character to glyph slot (FUN_0041a99c); anything else, the space included, becomes slot 0x51. */
const PUNCT: Record<string, number> = {
  '!': 0x45,
  '"': 0x4e,
  "'": 0x4d,
  '(': 0x46,
  ')': 0x47,
  '*': 0x50,
  '+': 0x4f,
  ',': 0x49,
  '-': 0x4c,
  '.': 0x4a,
  '/': 0x51,
  ':': 0x4b,
  '=': 0x48,
  Ä: 0x1c,
  Å: 0x1b,
  Ö: 0x1d,
  ä: 0x39,
  å: 0x38,
  ö: 0x3a,
};
export function glyphOf(ch: string): number {
  const c = ch.charCodeAt(0);
  if (c >= 65 && c <= 90) return c - 0x40;
  if (c >= 97 && c <= 122) return c - 0x43;
  if (c >= 48 && c <= 57) return c + 11;
  return PUNCT[ch] ?? BLANK;
}

/** The credits font; the space slot holds marker stripes, so a space only advances. */
export const CREDITS_FONT: GlyphFont = {
  height: LINE_H,
  gap: 1,
  glyph(ch: string): Glyph {
    return { ...GLYPHS[glyphOf(ch)], ink: ch !== ' ' };
  },
};

/**
 * Credits timing (state 1 of FUN_00420230 -> FUN_0041b14a): the text moves
 * up 1 px per 36 ms, and the screen closes once the first visible line
 * reaches index 0xc3 (the last line is gone).
 */
export const TICK_MS = 36;
export const END_LINE = 0xc3;
/** Text column, and the y of line 0 before scrolling. */
export const TEXT_X = 0x1e;
/** Text is clipped to y 25..455. */
export const CLIP = { top: 0x19, bottom: 0x1c7 };
/** Lines drawn per frame from the first visible one. */
export const VISIBLE_LINES = 21;

/** The scroll at `elapsedMs`: pixels moved, first line in view and whether the credits are over. */
export function creditsScroll(elapsedMs: number) {
  const scroll = Math.floor(elapsedMs / TICK_MS);
  const first = Math.floor(scroll / LINE_H);
  return { scroll, first, done: first >= END_LINE };
}

/** Where line `i` is drawn at `scroll`. */
export const lineY = (i: number, scroll: number) =>
  TEXT_X + i * LINE_H - scroll;
