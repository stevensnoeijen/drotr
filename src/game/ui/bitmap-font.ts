/**
 * The bitmap font stored under the CREDITS.ART picture (FUN_0041a7a0 mode 1: glyphs 1..29 at y 480, 30..81 at y 502,
 * 22 px high, widths at 0x46b918, a space is 10 px), which the credits and the help screens are written in
 * (FUN_0041af04). Each glyph is followed by a 1 px gap.
 */
/** Height of a glyph row, and the line height of the credits and the help. */
export const LINE_H = 22;
const WIDTHS = [
  255, 12, 10, 13, 14, 13, 9, 13, 14, 5, 5, 14, 9, 21, 12, 14, 14, 13, 13, 10,
  15, 12, 14, 17, 13, 12, 14, 12, 12, 14, 8, 8, 8, 8, 7, 7, 8, 9, 3, 4, 8, 6,
  13, 9, 8, 9, 9, 8, 7, 9, 8, 8, 11, 11, 8, 9, 8, 8, 8, 11, 5, 9, 9, 11, 9, 9,
  10, 9, 9, 3, 4, 5, 8, 3, 3, 3, 7, 3, 4, 6, 255, 10,
];
/** Glyph source rects, laid out like FUN_0041a7a0 mode 1. */
const GLYPHS: { x: number; y: number; w: number }[] = (() => {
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
  return PUNCT[ch] ?? 0x51;
}

/**
 * Writes `text` with its top left at (x, y) from the font `sheet` (the CREDITS.ART picture and the rows under it).
 * The space slot holds marker stripes in the sheet, so it only advances.
 */
export function drawBitmapText(
  ctx: CanvasRenderingContext2D,
  sheet: CanvasImageSource,
  text: string,
  x: number,
  y: number
): void {
  for (const ch of text) {
    const g = GLYPHS[glyphOf(ch)];
    if (g.w && ch !== ' ')
      ctx.drawImage(sheet, g.x, g.y, g.w, LINE_H, x, y, g.w, LINE_H);
    x += 1 + g.w;
  }
}
