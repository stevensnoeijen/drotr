import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
/**
 * Text as the EXE draws it (FUN_0041b640): GDI TextOut in "Book Antiqua" (ART/ANTQUA.TTF), transparent background,
 * black copy at +1,+1 then white on top. Fonts come from FUN_0041d5b0: CreateFontA cell height 15 (normal) and 13 (small).
 * A positive GDI height is the cell height (winAscent+winDescent = 2545/2048 em), so the CSS em size is height*2048/2545,
 * and (x, y) is the top of the cell like TextOut's default alignment.
 */
export const FONT = `'Antqua', 'Book Antiqua', serif`;
export const CELL = { normal: 15, small: 13 } as const;
export const emFor = (cell: number) => (cell * 2048) / 2545;
export const textStyle = (cell: number = CELL.normal, color = '#fff'): CSSProperties => ({
  fontFamily: FONT, fontSize: emFor(cell), lineHeight: `${cell}px`, color, whiteSpace: 'pre', fontWeight: 400,
  textShadow: color === '#fff' ? '1px 1px 0 #000' : undefined,
});
/** Flatten React children made of strings and numbers (e.g. `Autosave: {name}`) into one string. */
const plain = (c: ReactNode): string => Array.isArray(c) ? c.map(plain).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '';

/**
 * Draw text the way GDI did: Book Antiqua at the original pixel size with NONANTIALIASED_QUALITY (CreateFontA quality 3
 * in FUN_0041d5b0), no kerning, baseline at winAscent (1967/2545 of the cell), black copy at +1,+1 under the colour.
 * Rendered to a canvas at 1:1 and thresholded to hard pixels, so it scales up pixelated with the rest of the 640x480 screen.
 */
function drawText(canvas: HTMLCanvasElement, lines: string[], cell: number, color: string, shadow: boolean, w: number, align: CanvasTextAlign) {
  const h = lines.length * cell + 1; canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!; const base = Math.round((cell * 1967) / 2545);
  const pass = (dx: number, dy: number, rgb: [number, number, number]) => {
    const t = document.createElement('canvas'); t.width = w; t.height = h; const c = t.getContext('2d')!;
    c.font = `${emFor(cell)}px ${FONT}`; c.fontKerning = 'none'; c.textAlign = align; c.fillStyle = '#000';
    const ax = align === 'center' ? w / 2 : align === 'right' ? w - 1 : 0;
    lines.forEach((l, i) => c.fillText(l, Math.round(ax) + dx, i * cell + base + dy));
    const img = c.getImageData(0, 0, w, h); const d = img.data;
    for (let i = 0; i < d.length; i += 4) { const on = d[i + 3] >= 48; /* a low cut-off keeps thin stems, closer to hinted GDI glyphs than a 50% cut */ d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = on ? 255 : 0; }
    c.putImageData(img, 0, 0); ctx.drawImage(t, 0, 0);
  };
  const hex = color.replace('#', ''); const rgb: [number, number, number] = [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  if (shadow) pass(1, 1, [0, 0, 0]);
  pass(0, 0, rgb);
}
/** Greedy word wrap with the same font, for text boxes (the council log). */
function wrapLines(text: string, cell: number, w: number) {
  const c = document.createElement('canvas').getContext('2d')!; c.font = `${emFor(cell)}px ${FONT}`; c.fontKerning = 'none';
  const out: string[] = [];
  for (const para of text.split('\n')) { let line = '';
    for (const word of para.split(' ')) { const t = line ? `${line} ${word}` : word; if (line && c.measureText(t).width > w - 1) { out.push(line); line = word; } else line = t; }
    out.push(line); }
  return out;
}
const measure = (text: string, cell: number) => { const c = document.createElement('canvas').getContext('2d')!; c.font = `${emFor(cell)}px ${FONT}`; c.fontKerning = 'none'; return Math.ceil(c.measureText(text).width) + 2; };

export function Txt({ x, y, w, cell = CELL.normal, color = '#fff', children, style, onClick, align, wrap, flow }: {
  x?: number; y?: number; w?: number; cell?: number; color?: string; children: ReactNode; style?: CSSProperties; onClick?: () => void; align?: 'left' | 'center' | 'right';
  /** break into lines at `w` */ wrap?: boolean; /** take part in normal layout instead of absolute (x, y) */ flow?: boolean;
}) {
  const text = plain(children); const ref = useRef<HTMLCanvasElement>(null);
  const lines = wrap && w ? wrapLines(text, cell, w) : text.split('\n');
  const width = w ?? Math.max(1, ...lines.map((l) => measure(l, cell)));
  useEffect(() => { if (ref.current) drawText(ref.current, lines, cell, color.length === 7 ? color : '#ffffff', color === '#fff', width, align ?? 'left'); }); // redraw on every render: cheap at 640x480
  return <canvas ref={ref} onClick={onClick} aria-label={text} role="img" data-text={text}
    style={{ position: flow ? 'relative' : 'absolute', display: 'block', left: flow ? undefined : x, top: flow ? undefined : y, width, height: lines.length * cell + 1, imageRendering: 'pixelated', cursor: onClick ? 'pointer' : undefined, ...style }} />;
}
/** Button using the original normal/hover images (FUN_0045db60: position, two source rects, hotkey). */
import { useState } from 'react';
import type { ArtLibrary, ArtName, Rect } from '../data/art';
import { ArtImage } from './art-image';
import { audio, SFX } from '../audio/audio';
export function ArtButton({ art, sheet, x, y, normal, hover, onClick, disabled, title, sound = SFX.menuClick }: {
  art: ArtLibrary; sheet: ArtName; x: number; y: number; normal: Rect; hover?: Rect; onClick?: () => void; disabled?: boolean; title?: string; sound?: number;
}) {
  const [over, setOver] = useState(false);
  return <div onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)} title={title}>
    <ArtImage art={art} sheet={sheet} src={over && hover && !disabled ? hover : normal} x={x} y={y} onClick={disabled ? undefined : () => { audio.play(sound); onClick?.(); }} style={disabled ? { opacity: 0.45 } : undefined} />
  </div>;
}
