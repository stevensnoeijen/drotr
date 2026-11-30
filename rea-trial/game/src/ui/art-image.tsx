import { useEffect, useRef, type CSSProperties } from 'react';
import type { ArtLibrary, ArtName, Rect } from '../data/art';

/** Draws one rectangle of a decoded .ART sheet, positioned in the 640x480 screen space. */
export function ArtImage({ art, sheet, src, x = 0, y = 0, style, onClick, title }: {
  art: ArtLibrary; sheet: ArtName; src: Rect; x?: number; y?: number; style?: CSSProperties; onClick?: () => void; title?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current!; c.width = src.w; c.height = src.h; const ctx = c.getContext('2d')!; ctx.clearRect(0, 0, src.w, src.h); ctx.drawImage(art.crop(sheet, src), 0, 0); }, [art, sheet, src.x, src.y, src.w, src.h]);
  return <canvas ref={ref} title={title} onClick={onClick} style={{ position: 'absolute', left: x, top: y, width: src.w, height: src.h, imageRendering: 'pixelated', cursor: onClick ? 'pointer' : undefined, ...style }} />;
}
