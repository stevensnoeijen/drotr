import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

import { drawTextLines, measureText, textLines } from '~/engine/ui/bitmap-text';

import { ANTQUA, CELL, emFor, FONT } from './fonts';

export { CELL, emFor, FONT } from './fonts';

/**
 * Text as the EXE draws it (FUN_0041b640): Antqua at the original cell size,
 * transparent background, black copy at +1,+1 then white on top, and (x, y)
 * the top of the cell like TextOut's default alignment (see fonts.ts).
 */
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

/** Flattens React children made of strings and numbers (e.g. `Autosave: {name}`) into one string. */
export const plainText = (c: ReactNode): string =>
  Array.isArray(c)
    ? c.map(plainText).join('')
    : typeof c === 'string' || typeof c === 'number'
      ? String(c)
      : '';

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
  const opts = { font: ANTQUA, cell, width: w, wrap };
  const lines = textLines(text, opts);
  const width =
    w ?? Math.max(1, ...lines.map((l) => measureText(ANTQUA, cell, l)));
  // Redrawn on every render: cheap at 640x480.
  useEffect(() => {
    if (ref.current) {
      drawTextLines(ref.current, lines, {
        ...opts,
        color: color.length === 7 ? color : '#ffffff',
        shadow: color === '#fff',
        width,
        align: align ?? 'left',
      });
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
        imageRendering: 'pixelated',
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    />
  );
}
