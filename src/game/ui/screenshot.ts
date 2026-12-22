/**
 * F12 in the original saves what is on the screen (FUN_00415d30 polls the key in every mode and calls FUN_0041c940, which writes
 * `Screen<N>.tga`, 8 bits, 640x480, with N counting up from 0 each run). The remake makes a PNG of the view
 * with the same names, but keeps it in the browser (`screenshot-store.ts`) instead, for the main menu to show.
 */

import { audio, SFX } from '../audio/sounds';

import { addScreenshot } from './screenshot-store';

/** The size of the original's screen, which every screen but the battle is laid out on. */
const WIDTH = 640;
const HEIGHT = 480;

/** Sent on `window` when a picture has been kept. */
export const SCREENSHOT_KEPT = 'screenshot-kept';

let counter = 0;
/** `Screen0.png`, `Screen1.png`, ...: the counter starts at 0 every run, as the original's. */
export const nextScreenshotName = (): string => `Screen${counter++}.png`;

/** A canvas or video of a screen, and where it lies in the 640x480 picture. */
export interface Placed {
  source: CanvasImageSource;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Every visible canvas and video under `root`, in document order (which is the order they are painted in, the
 * screens being absolutely positioned layers), placed in 640x480 whatever the window scale `root` is shown at.
 */
export function placedLayers(root: HTMLElement): Placed[] {
  const stage = root.getBoundingClientRect();
  if (!stage.width) return [];
  const k = WIDTH / stage.width;
  const out: Placed[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('canvas, video')) {
    const b = el.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    out.push({
      source: el as unknown as CanvasImageSource,
      x: (b.left - stage.left) * k,
      y: (b.top - stage.top) * k,
      w: b.width * k,
      h: b.height * k,
    });
  }
  return out;
}

/**
 * A picture of a 640x480 screen made of its layers. Only canvases and videos are in it: the parts of a screen
 * that are drawn with CSS (an outline, a border) and the Options colour sliders' filter are not.
 */
export function composeStage(root: HTMLElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = WIDTH;
  out.height = HEIGHT;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.imageSmoothingEnabled = false;
  for (const l of placedLayers(root))
    ctx.drawImage(l.source, l.x, l.y, l.w, l.h);
  return out;
}

/** Gives the picture of the battle, which fills the window and is drawn by Pixi; set while a battle is on screen. */
let battleView: (() => HTMLCanvasElement | undefined) | null = null;

/** Makes the screenshot key take the battle's picture while it is on screen; returns what takes it away again. */
export function showBattleView(
  source: () => HTMLCanvasElement | undefined
): () => void {
  battleView = source;
  return () => {
    if (battleView === source) battleView = null;
  };
}

/** The picture of whatever is on screen: the battle, or else the 640x480 stage `root`. */
export function captureView(
  root: HTMLElement | null
): HTMLCanvasElement | undefined {
  return battleView?.() ?? (root ? composeStage(root) : undefined);
}

/** Keeps the picture in the browser, where the main menu lists it (see `screenshot-store.ts`). */
export function saveScreenshot(
  canvas: HTMLCanvasElement,
  name = nextScreenshotName()
): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    // A click says it was kept, and tells the open gallery to reload.
    void addScreenshot(name, blob).then((kept) => {
      if (!kept) return;
      audio.play(SFX.menuClick);
      dispatchEvent(new Event(SCREENSHOT_KEPT));
    });
  }, 'image/png');
}

/** The screenshot key, F10 (the original's is F12, which a browser keeps for its developer tools): keeps a screenshot of what is on screen. A held key does not repeat. */
export function onScreenshotKey(e: KeyboardEvent): void {
  if (e.key !== 'F10') return;
  // F10 would otherwise focus the browser's menu bar (Firefox) or do nothing; the page keeps it.
  e.preventDefault();
  if (e.repeat) return;
  const canvas = captureView(document.querySelector('[data-screenshot-root]'));
  if (canvas) saveScreenshot(canvas);
}
