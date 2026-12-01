import type { PixelFont } from '~/engine/ui/bitmap-text';

/**
 * The game's text font (FUN_0041b640): GDI TextOut in "Book Antiqua"
 * (ART/ANTQUA.TTF). Fonts come from FUN_0041d5b0: CreateFontA cell height 15
 * (normal) and 13 (small), NONANTIALIASED_QUALITY. A positive GDI height is
 * the cell height (winAscent + winDescent = 2545/2048 em), so the CSS em size
 * is height * 2048 / 2545, and the baseline sits at winAscent (1967/2545 of
 * the cell).
 */
export const FONT = `'Antqua', 'Book Antiqua', serif`;
export const CELL = { normal: 15, small: 13 } as const;
export const emFor = (cell: number) => (cell * 2048) / 2545;

/** Antqua as pixel text; a low alpha cut-off keeps thin stems, closer to hinted GDI glyphs than a 50% cut. */
export const ANTQUA: PixelFont = {
  family: FONT,
  emPerCell: 2048 / 2545,
  baseline: 1967 / 2545,
  cutoff: 48,
};
