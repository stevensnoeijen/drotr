import {
  useContext,
  useEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';

import { EnhancedGraphicsContext } from './enhanced-graphics';

/**
 * Text as the EXE draws it (FUN_0041b640): GDI TextOut in "Book Antiqua"
 * (ART/ANTQUA.TTF), transparent background, black copy at +1,+1 then white
 * on top. Fonts come from FUN_0041d5b0: CreateFontA cell height 15 (normal)
 * and 13 (small). A positive GDI height is the cell height
 * (winAscent + winDescent = 2545/2048 em), so the CSS em size is
 * height * 2048 / 2545, and (x, y) is the top of the cell like TextOut's
 * default alignment.
 */
export const FONT = `'Antqua', 'Book Antiqua', serif`;
/**
 * Text colour of the council panels, which sit on parchment. Every council string goes through the same
 * FUN_0041b640 TextOut as the other screens; on COUNCIL.ART's palette (entries 0 and 246..255 are all black) the
 * EXE gives no colour of its own here, so this is a dark brown-grey matched to the original's digits in video frames.
 */
export const INK = '#4a3c30';
export const CELL = { normal: 15, small: 13 } as const;
export const emFor = (cell: number) => (cell * 2048) / 2545;

export const textStyle = (
  cell: number = CELL.normal,
  color = '#fff'
): CSSProperties => ({
  fontFamily: FONT,
  fontSize: emFor(cell),
  lineHeight: `${cell}px`,
  color,
  whiteSpace: 'pre',
  fontWeight: 400,
  textShadow: color === '#fff' ? '1px 1px 0 #000' : undefined,
});

/** Flattens React children made of strings and numbers (e.g. `Week {week}, {year}`) into one string. */
export const plainText = (c: ReactNode): string =>
  Array.isArray(c)
    ? c.map(plainText).join('')
    : typeof c === 'string' || typeof c === 'number'
      ? String(c)
      : '';

/** "#rrggbb" as [r, g, b]. */
export const hexRgb = (color: string): [number, number, number] => {
  const hex = color.replace('#', '');
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
};

/**
 * The outline, in screen pixels, that enhanced text is drawn with in its own
 * colour. The hard pixels of the plain rendering are lit from about a fifth
 * covered, so plain anti-aliasing has little over half their ink and reads thin
 * and pale; this width puts down as much as they do at both cell sizes.
 */
export const ENHANCED_STROKE = 0.55;

/**
 * Draws text the way GDI did: Book Antiqua at the original pixel size with
 * NONANTIALIASED_QUALITY (CreateFontA quality 3 in FUN_0041d5b0), no kerning,
 * baseline at winAscent (1967/2545 of the cell), black copy at +1,+1 under
 * the colour. Rendered to a canvas at 1:1 and thresholded to hard pixels, so
 * it scales up pixelated with the rest of the 640x480 screen.
 *
 * With `enhanced` (device pixels per screen pixel, see `EnhancedGraphicsContext`) it is instead
 * drawn anti-aliased at that resolution, in the same place, and emboldened to
 * the weight of the hard pixels.
 */
export function drawText(
  canvas: HTMLCanvasElement,
  lines: string[],
  cell: number,
  color: string,
  shadow: boolean,
  w: number,
  align: CanvasTextAlign,
  enhanced = 0
) {
  const h = lines.length * cell + 1;
  canvas.width = enhanced ? Math.round(w * enhanced) : w;
  canvas.height = enhanced ? Math.round(h * enhanced) : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const base = Math.round((cell * 1967) / 2545);
  const ax = align === 'center' ? w / 2 : align === 'right' ? w - 1 : 0;
  const write = (
    c: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    fill: string
  ) => {
    c.font = `${emFor(cell)}px ${FONT}`;
    c.fontKerning = 'none';
    c.textAlign = align;
    c.fillStyle = fill;
    if (enhanced) {
      c.strokeStyle = fill;
      c.lineWidth = ENHANCED_STROKE;
      c.lineJoin = 'round';
    }
    lines.forEach((l, i) => {
      const x = Math.round(ax) + dx;
      const y = i * cell + base + dy;
      c.fillText(l, x, y);
      if (enhanced) c.strokeText(l, x, y);
    });
  };
  if (enhanced) {
    ctx.scale(enhanced, enhanced);
    if (shadow) write(ctx, 1, 1, '#000');
    write(ctx, 0, 0, color);
    return;
  }
  const pass = (dx: number, dy: number, rgb: [number, number, number]) => {
    const t = document.createElement('canvas');
    t.width = w;
    t.height = h;
    const c = t.getContext('2d')!;
    write(c, dx, dy, '#000');
    const img = c.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      // A low cut-off keeps thin stems, closer to hinted GDI glyphs than a 50% cut.
      const on = d[i + 3] >= 48;
      d[i] = rgb[0];
      d[i + 1] = rgb[1];
      d[i + 2] = rgb[2];
      d[i + 3] = on ? 255 : 0;
    }
    c.putImageData(img, 0, 0);
    ctx.drawImage(t, 0, 0);
  };
  if (shadow) pass(1, 1, [0, 0, 0]);
  pass(0, 0, hexRgb(color));
}

const measureContext = () => {
  const c = document.createElement('canvas').getContext('2d');
  if (c) {
    c.font = `${emFor(CELL.normal)}px ${FONT}`;
    c.fontKerning = 'none';
  }
  return c;
};

/** Greedy word wrap with the same font, for text boxes (the council log). */
export function wrapLines(text: string, cell: number, w: number) {
  const c = measureContext();
  if (c) c.font = `${emFor(cell)}px ${FONT}`;
  const width = (t: string) => c?.measureText(t).width ?? t.length * cell * 0.5;
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? `${line} ${word}` : word;
      if (line && width(t) > w - 1) {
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

const measure = (text: string, cell: number) => {
  const c = measureContext();
  if (!c) return Math.ceil(text.length * cell * 0.5) + 2;
  c.font = `${emFor(cell)}px ${FONT}`;
  return Math.ceil(c.measureText(text).width) + 2;
};

export function Txt({
  x,
  y,
  w,
  cell = CELL.normal,
  color = '#fff',
  children,
  style,
  onClick,
  align,
  wrap,
  flow,
}: {
  x?: number;
  y?: number;
  w?: number;
  cell?: number;
  color?: string;
  children: ReactNode;
  style?: CSSProperties;
  onClick?: () => void;
  align?: 'left' | 'center' | 'right';
  /** Break into lines at `w`. */
  wrap?: boolean;
  /** Take part in normal layout instead of absolute (x, y). */
  flow?: boolean;
}) {
  const text = plainText(children);
  const ref = useRef<HTMLCanvasElement>(null);
  const lines = wrap && w ? wrapLines(text, cell, w) : text.split('\n');
  const width = w ?? Math.max(1, ...lines.map((l) => measure(l, cell)));
  const enhanced = useContext(EnhancedGraphicsContext);
  // Redrawn on every render: cheap at 640x480.
  useEffect(() => {
    if (ref.current) {
      drawText(
        ref.current,
        lines,
        cell,
        color.length === 7 ? color : '#ffffff',
        color === '#fff',
        width,
        align ?? 'left',
        enhanced
      );
    }
  });
  return (
    <canvas
      ref={ref}
      onClick={onClick}
      aria-label={text}
      role="img"
      data-text={text}
      style={{
        position: flow ? 'relative' : 'absolute',
        display: 'block',
        left: flow ? undefined : x,
        top: flow ? undefined : y,
        width,
        height: lines.length * cell + 1,
        imageRendering: enhanced ? 'auto' : 'pixelated',
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    />
  );
}
