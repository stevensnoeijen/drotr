import { useEffect, useRef, type CSSProperties } from 'react';

import type { Rect } from '~/engine/assets/art-library';

import type { Art, ArtName } from '../data/assets';

/** Draws one rectangle of a decoded .ART sheet, positioned in the 640x480 screen space. */
export function ArtImage({
  art,
  sheet,
  src,
  x = 0,
  y = 0,
  style,
  onClick,
  title,
}: {
  art: Art;
  sheet: ArtName;
  src: Rect;
  x?: number;
  y?: number;
  style?: CSSProperties;
  onClick?: () => void;
  title?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { x: sx, y: sy, w, h } = src;
  useEffect(() => {
    const c = ref.current!;
    c.width = w;
    c.height = h;
    // an empty rectangle draws nothing, as the original's blit does; drawImage would throw on it
    if (w <= 0 || h <= 0) return;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(art.crop(sheet, { x: sx, y: sy, w, h }), 0, 0);
  }, [art, sheet, sx, sy, w, h]);
  return (
    <canvas
      ref={ref}
      title={title}
      onClick={onClick}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        imageRendering: 'pixelated',
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    />
  );
}
