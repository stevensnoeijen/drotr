import { useContext, useEffect, useRef, type CSSProperties } from 'react';

import type { Rect } from '~/engine/assets/art-library';
import { upscaleFactor, xbrUpscale } from '~/engine/render/xbr-upscale';

import type { Art, ArtName } from '../data/assets';
import { EnhancedGraphicsContext } from './enhanced-graphics';

/**
 * Draws one rectangle of a decoded .ART sheet, positioned in the 640x480 screen
 * space; with Enhanced graphics, redrawn larger with smoothed edges.
 */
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
  const factor = upscaleFactor(useContext(EnhancedGraphicsContext));
  useEffect(() => {
    const c = ref.current!;
    c.width = w;
    c.height = h;
    // an empty rectangle draws nothing, as the original's blit does; drawImage would throw on it
    if (w <= 0 || h <= 0) return;
    const crop = art.crop(sheet, { x: sx, y: sy, w, h });
    const image = factor > 1 ? xbrUpscale(crop, factor) : crop;
    if (image !== crop) {
      c.width = image.width;
      c.height = image.height;
    }
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(image, 0, 0);
  }, [art, sheet, sx, sy, w, h, factor]);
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
        // An upscaled canvas is scaled down to fit, which smoothing suits.
        imageRendering: factor > 1 ? 'auto' : 'pixelated',
        cursor: onClick ? 'pointer' : undefined,
        ...style,
      }}
    />
  );
}
