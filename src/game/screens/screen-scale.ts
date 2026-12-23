import { useEffect, useState } from 'react';

/** The original screens' size, which the DOM screens are laid out on. */
export const SCREEN_W = 640;
export const SCREEN_H = 480;
/** Below this scale in a portrait window the screens are too small to use, and the rotate card shows. */
export const MIN_USABLE_SCALE = 0.75;

/**
 * The scale that fits the 640x480 screen in a window, shape kept. There is
 * no minimum: a small window shrinks the screen rather than cutting it off.
 */
export function screenScale(w: number, h: number): number {
  return Math.min(w / SCREEN_W, h / SCREEN_H);
}

/** Whether the rotate card replaces the screens: a portrait window where they would be too small. */
export function needsRotate(w: number, h: number): boolean {
  return h > w && screenScale(w, h) < MIN_USABLE_SCALE;
}

/** The window's size, kept up to date on resize. */
export function useWindowSize(): { w: number; h: number } {
  const [size, setSize] = useState(() => ({
    w: innerWidth,
    h: innerHeight,
  }));
  useEffect(() => {
    const fit = () => setSize({ w: innerWidth, h: innerHeight });
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);
  return size;
}

/** The scale of the 640x480 screens for the current window. */
export function useScreenScale(): number {
  const { w, h } = useWindowSize();
  return screenScale(w, h);
}

/**
 * Style centring a 640x480 screen in its parent at `scale`. A grid cell
 * would overflow to the right once the screen is wider than the window.
 */
export function stageStyle(scale: number) {
  return {
    width: SCREEN_W,
    height: SCREEN_H,
    position: 'absolute',
    left: '50%',
    top: '50%',
    marginLeft: -SCREEN_W / 2,
    marginTop: -SCREEN_H / 2,
    transform: `scale(${scale})`,
  } as const;
}
