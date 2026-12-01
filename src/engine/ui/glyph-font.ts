import { Container, Sprite, type Texture } from 'pixi.js';

/** One glyph of a strip font: where it is in the art, and whether it has ink. */
export interface Glyph {
  x: number;
  y: number;
  w: number;
  /** False for glyphs that only advance (a space slot holding marker art). */
  ink: boolean;
}

/**
 * A bitmap font cut from an art sheet: glyphs of one height laid out in
 * strips, each with its own width.
 */
export interface GlyphFont {
  height: number;
  /** Extra pixels between glyphs. */
  gap: number;
  glyph(ch: string): Glyph;
}

/** A glyph placed on a line. */
export interface PlacedGlyph {
  glyph: Glyph;
  x: number;
}

/** Lays out a line: the inked glyphs with their x offsets, and the total advance. */
export function layoutGlyphs(
  font: GlyphFont,
  text: string
): { glyphs: PlacedGlyph[]; width: number } {
  const glyphs: PlacedGlyph[] = [];
  let x = 0;
  for (const ch of text) {
    const g = font.glyph(ch);
    if (g.ink && g.w > 0) glyphs.push({ glyph: g, x });
    x += g.w + font.gap;
  }
  return { glyphs, width: x };
}

/** A line of strip-font text as sprites; `texture` cuts a glyph from the art. */
export function glyphLine(
  font: GlyphFont,
  text: string,
  texture: (g: Glyph) => Texture
): Container {
  const line = new Container();
  for (const p of layoutGlyphs(font, text).glyphs) {
    const s = new Sprite(texture(p.glyph));
    s.x = p.x;
    line.addChild(s);
  }
  return line;
}
