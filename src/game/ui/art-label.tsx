import { useContext, useEffect, useRef } from 'react';

import { TextResolutionContext } from './enhanced-graphics';

/**
 * The uncial font of the labels painted into MENU.ART ("SFX", "Scroll
 * speed", ...); Antqua stands in when the optional font did not load.
 */
const LABEL_FONT = `'Uncial', 'Antqua', serif`;
/** The labels' gold, light at the top of a letter and dark at its foot, sampled from MENU.ART. */
const GOLD = ['#f4c873', '#d9a45c', '#a9782d'] as const;
/** Their dark brown shadow, one pixel down and right. */
const SHADOW = '#3a2411';

/**
 * A label for something the remake adds to a menu screen, lettered like the
 * labels painted into MENU.ART: gold uncial with a dark shadow. It is drawn
 * on a canvas at the display's resolution, so it stays smooth and sharp at any screen size. (x, y) is the top left of the text, or its top right with
 * `align="right"`.
 */
export function ArtLabel({
  x,
  y,
  size = 17,
  align = 'left',
  children,
}: {
  x: number;
  y: number;
  /** The font size in pixels of the 640x480 screen. */
  size?: number;
  align?: 'left' | 'right';
  children: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const font = `${size}px ${LABEL_FONT}`;
  const h = Math.ceil(size * 1.3) + 1;
  const w = measure(children, font) + 2;
  const resolution = useContext(TextResolutionContext);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    c.width = Math.round(w * resolution);
    c.height = Math.round(h * resolution);
    ctx.scale(resolution, resolution);
    ctx.font = font;
    ctx.textBaseline = 'top';
    ctx.fillStyle = SHADOW;
    ctx.fillText(children, 1, 1);
    const top = size * 0.15;
    const gold = ctx.createLinearGradient(0, top, 0, top + size * 0.85);
    GOLD.forEach((g, i) => gold.addColorStop(i / (GOLD.length - 1), g));
    ctx.fillStyle = gold;
    ctx.fillText(children, 0, 0);
  }, [children, font, size, w, h, resolution]);
  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={children}
      style={{
        position: 'absolute',
        left: align === 'right' ? x - w : x,
        top: y,
        width: w,
        height: h,
        pointerEvents: 'none',
      }}
    />
  );
}

const measure = (text: string, font: string) => {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return Math.ceil(text.length * 9);
  c.font = font;
  return Math.ceil(c.measureText(text).width);
};
