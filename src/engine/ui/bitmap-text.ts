import { Sprite, Texture, type DestroyOptions } from 'pixi.js';

/**
 * A font drawn the way old GDI text was: at a fixed cell height in whole
 * pixels, without anti-aliasing. `emPerCell` turns the cell height (ascent +
 * descent) into the CSS em size and `baseline` is where the baseline sits as a
 * fraction of the cell.
 */
export interface PixelFont {
  family: string;
  emPerCell: number;
  baseline: number;
  /** Alpha (0..255) from which a coverage pixel counts as ink. */
  cutoff: number;
}

export interface TextOptions {
  font: PixelFont;
  /** Cell (line) height in pixels. */
  cell: number;
  /** "#rrggbb". */
  color?: string;
  /** Black copy one pixel down and right, under the text. */
  shadow?: boolean;
  /** Box width; text is aligned in it and wrapped at it with `wrap`. */
  width?: number;
  align?: 'left' | 'center' | 'right';
  wrap?: boolean;
}

/** "#rrggbb" as [r, g, b]. */
export const hexRgb = (color: string): [number, number, number] => {
  const hex = color.replace('#', '');
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
};

/** The CSS font for `cell` pixel cells. */
export const cssFont = (font: PixelFont, cell: number) =>
  `${cell * font.emPerCell}px ${font.family}`;

/**
 * Turns anti-aliased coverage into hard pixels of one colour: pixels at or
 * above `cutoff` alpha become opaque `rgb`, the rest transparent. In place.
 */
export function hardenPixels(
  data: Uint8ClampedArray,
  rgb: [number, number, number],
  cutoff: number
) {
  for (let i = 0; i < data.length; i += 4) {
    const on = data[i + 3] >= cutoff;
    data[i] = rgb[0];
    data[i + 1] = rgb[1];
    data[i + 2] = rgb[2];
    data[i + 3] = on ? 255 : 0;
  }
}

/** Greedy word wrap at `width` (paragraphs split on "\n"). */
export function wrapText(
  text: string,
  width: number,
  measure: (t: string) => number
): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? `${line} ${word}` : word;
      if (line && measure(t) > width - 1) {
        out.push(line);
        line = word;
      } else {
        line = t;
      }
    }
    out.push(line);
  }
  return out;
}

let measureCtx: CanvasRenderingContext2D | null | undefined;
const context = () =>
  measureCtx === undefined
    ? (measureCtx = document.createElement('canvas').getContext('2d'))
    : measureCtx;

/** Advance width of `text` in the font (an estimate without a canvas). */
export function textWidth(font: PixelFont, cell: number, text: string) {
  const c = context();
  if (!c) return text.length * cell * 0.5;
  c.font = cssFont(font, cell);
  c.fontKerning = 'none';
  return c.measureText(text).width;
}

/** Box width for `text`: its width plus the shadow's extra column and a pixel of slack. */
export const measureText = (font: PixelFont, cell: number, text: string) =>
  Math.ceil(textWidth(font, cell, text)) + 2;

/** The lines `text` takes with these options. */
export function textLines(text: string, o: TextOptions): string[] {
  return o.wrap && o.width
    ? wrapText(text, o.width, (t) => textWidth(o.font, o.cell, t))
    : text.split('\n');
}

/**
 * Draws lines of text into `canvas` (resizing it) as GDI did: the font at the
 * cell size with no kerning, baseline at the font's baseline, thresholded to
 * hard pixels, with an optional black copy at +1,+1 under the colour.
 */
export function drawTextLines(
  canvas: HTMLCanvasElement,
  lines: string[],
  o: TextOptions & { width: number }
) {
  const { font, cell, width: w } = o;
  const h = lines.length * cell + 1;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const align = o.align ?? 'left';
  const base = Math.round(cell * font.baseline);
  const ax = align === 'center' ? w / 2 : align === 'right' ? w - 1 : 0;
  const pass = (dx: number, dy: number, rgb: [number, number, number]) => {
    const t = document.createElement('canvas');
    t.width = w;
    t.height = h;
    const c = t.getContext('2d');
    if (!c) return;
    c.font = cssFont(font, cell);
    c.fontKerning = 'none';
    c.textAlign = align;
    c.fillStyle = '#000';
    lines.forEach((l, i) =>
      c.fillText(l, Math.round(ax) + dx, i * cell + base + dy)
    );
    const img = c.getImageData(0, 0, w, h);
    hardenPixels(img.data, rgb, font.cutoff);
    c.putImageData(img, 0, 0);
    ctx.drawImage(t, 0, 0);
  };
  if (o.shadow) pass(1, 1, [0, 0, 0]);
  pass(0, 0, hexRgb(o.color ?? '#ffffff'));
}

/** A sprite that owns its texture and frees it when destroyed. */
export class CanvasSprite extends Sprite {
  constructor(readonly canvas: HTMLCanvasElement) {
    super(CanvasSprite.textureOf(canvas));
  }

  /** Swaps in a redrawn canvas. */
  redraw(canvas: HTMLCanvasElement) {
    const old = this.texture;
    this.texture = CanvasSprite.textureOf(canvas);
    if (!old.destroyed) old.destroy(true);
  }

  override destroy(options?: DestroyOptions) {
    const t = this.texture;
    super.destroy(options);
    if (!t.destroyed) t.destroy(true);
  }

  private static textureOf(canvas: HTMLCanvasElement) {
    const t = Texture.from(canvas, true);
    t.source.scaleMode = 'nearest';
    return t;
  }
}

/**
 * Pixel text as a sprite: rendered once to a canvas at 1:1, so it scales up
 * in hard pixels with the rest of the stage. Call `setText` to change it.
 */
export class BitmapText extends CanvasSprite {
  private current: string;

  constructor(
    text: string,
    private readonly o: TextOptions
  ) {
    super(BitmapText.render(text, o));
    this.current = text;
  }

  get text() {
    return this.current;
  }

  setText(text: string) {
    if (text === this.current) return;
    this.current = text;
    this.redraw(BitmapText.render(text, this.o));
  }

  private static render(text: string, o: TextOptions) {
    const lines = textLines(text, o);
    const width =
      o.width ??
      Math.max(1, ...lines.map((l) => measureText(o.font, o.cell, l)));
    const canvas = document.createElement('canvas');
    drawTextLines(canvas, lines, { ...o, width });
    return canvas;
  }
}
