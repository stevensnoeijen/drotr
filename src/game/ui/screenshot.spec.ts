import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  captureView,
  nextScreenshotName,
  onScreenshotKey,
  placedLayers,
  saveScreenshot,
  showBattleView,
} from './screenshot';
import { addScreenshot } from './screenshot-store';

vi.mock('./screenshot-store', () => ({
  addScreenshot: vi.fn(async () => true),
}));
vi.mock('../audio/sounds', () => ({
  audio: { play: vi.fn() },
  SFX: { menuClick: 0 },
}));

/** An element whose box is where the test says. */
const box = (
  tag: string,
  [left, top, width, height]: number[],
  parent: HTMLElement | null = null
) => {
  const el = document.createElement(tag);
  el.getBoundingClientRect = () =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
    }) as DOMRect;
  parent?.append(el);
  return el;
};

describe('screenshot names', () => {
  it('count up from 0 as the original’s Screen<N> files do, as PNGs', () => {
    expect([nextScreenshotName(), nextScreenshotName()]).toEqual([
      'Screen0.png',
      'Screen1.png',
    ]);
  });
});

describe('placedLayers', () => {
  it('places each canvas in the 640x480 picture, whatever the scale the stage is shown at', () => {
    // The stage shown at twice its size, 100 px from the left and 20 from the top of the window.
    const stage = box('div', [100, 20, 1280, 960]);
    const a = box('canvas', [100, 20, 1280, 960], stage);
    const b = box(
      'canvas',
      [100 + 2 * 0x5f, 20 + 2 * 0xab, 2 * 120, 2 * 40],
      stage
    );
    expect(placedLayers(stage)).toEqual([
      { source: a, x: 0, y: 0, w: 640, h: 480 },
      { source: b, x: 0x5f, y: 0xab, w: 120, h: 40 },
    ]);
  });

  it('leaves out what has no size or is hidden', () => {
    const stage = box('div', [0, 0, 640, 480]);
    box('canvas', [0, 0, 0, 0], stage);
    const hidden = box('canvas', [0, 0, 10, 10], stage);
    hidden.style.visibility = 'hidden';
    const shown = box('canvas', [5, 6, 10, 10], stage);
    document.body.append(stage);
    expect(placedLayers(stage).map((l) => l.source)).toEqual([shown]);
    stage.remove();
  });
});

describe('what F12 takes', () => {
  const battle = document.createElement('canvas');
  afterEach(() => vi.restoreAllMocks());

  it('is the battle while one is on screen, else the stage', () => {
    const stage = box('div', [0, 0, 640, 480]);
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    })) as never;
    const off = showBattleView(() => battle);
    expect(captureView(stage)).toBe(battle);
    off();
    const view = captureView(stage)!;
    expect([view.width, view.height]).toEqual([640, 480]);
    expect(captureView(null)).toBeUndefined();
  });
});

describe('the F12 key', () => {
  it('keeps the picture as the next Screen<N>.png, once per press', async () => {
    const canvas = document.createElement('canvas');
    canvas.toBlob = (cb) => cb(new Blob(['png']));
    const off = showBattleView(() => canvas);
    const f12 = (init: KeyboardEventInit = {}) =>
      onScreenshotKey(new KeyboardEvent('keydown', { key: 'F12', ...init }));
    f12();
    f12({ repeat: true });
    onScreenshotKey(new KeyboardEvent('keydown', { key: 'F11' }));
    off();
    await vi.waitFor(() => expect(addScreenshot).toHaveBeenCalledTimes(1));
    expect(vi.mocked(addScreenshot).mock.calls[0][0]).toMatch(
      /^Screen\d+\.png$/
    );
    saveScreenshot(canvas, 'Screen9.png');
    await vi.waitFor(() => expect(addScreenshot).toHaveBeenCalledTimes(2));
    expect(vi.mocked(addScreenshot).mock.calls[1][0]).toBe('Screen9.png');
  });
});
