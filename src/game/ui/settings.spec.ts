import { describe, expect, it } from 'vitest';

import {
  battleFramePeriodMs,
  battleFramesPerSecond,
  cssFilter,
  DEFAULT_SLIDERS,
  defaultSettings,
  gameSpeedFactor,
  loadSettings,
  saveSettings,
} from './settings';

const memory = (): Storage => {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
};

describe('settings', () => {
  it('start at the DRACULA.CFG defaults, with autosave on', () => {
    expect(loadSettings(memory())).toEqual({
      sliders: DEFAULT_SLIDERS,
      autosave: true,
      enhancedGraphics: false,
    });
  });

  it('round-trip through storage', () => {
    const storage = memory();
    saveSettings(
      {
        sliders: [1, 2, 3, 4, 5, 6, 7],
        autosave: false,
        enhancedGraphics: true,
      },
      storage
    );
    expect(loadSettings(storage)).toEqual({
      sliders: [1, 2, 3, 4, 5, 6, 7],
      autosave: false,
      enhancedGraphics: true,
    });
  });

  it('read the sliders stored before the Autosave option, with autosave on', () => {
    const storage = memory();
    storage.setItem('drotr:settings', '[1,2,3,4,5,6,7]');
    expect(loadSettings(storage)).toEqual({
      sliders: [1, 2, 3, 4, 5, 6, 7],
      autosave: true,
      enhancedGraphics: false,
    });
    storage.setItem('drotr:settings', '{"sliders":[1,2,3,4,5,6,7]}');
    expect(loadSettings(storage).autosave).toBe(true);
    expect(loadSettings(storage).enhancedGraphics).toBe(false);
  });

  it('ignore stored values of the wrong shape', () => {
    const storage = memory();
    for (const bad of [
      '[1,2]',
      '{oops',
      '{"sliders":[1,2],"autosave":false}',
      'null',
      '3',
    ]) {
      storage.setItem('drotr:settings', bad);
      expect(loadSettings(storage)).toEqual(defaultSettings());
    }
  });

  it('leave the picture unchanged at the defaults', () => {
    expect(cssFilter(DEFAULT_SLIDERS)).toBe(
      'brightness(1) saturate(1) contrast(1)'
    );
  });

  it('scales brightness, colour and contrast from their sliders', () => {
    expect(cssFilter([0, 0, 0, 0, 0, 50, 50])).toBe(
      'brightness(0.5) saturate(0) contrast(0.5)'
    );
    expect(cssFilter([0, 0, 97, 97, 97, 50, 50])).toBe(
      'brightness(1.47) saturate(1) contrast(1.47)'
    );
  });
});

describe('game speed (FUN_00421320)', () => {
  it('runs 20 frames a second, one every 50 ms, at the default slider', () => {
    expect(battleFramesPerSecond(DEFAULT_SLIDERS[5])).toBe(20);
    expect(battleFramePeriodMs(DEFAULT_SLIDERS[5])).toBe(50);
    expect(gameSpeedFactor(DEFAULT_SLIDERS[5])).toBe(1);
  });

  it('spans 10 to 30 frames a second over the slider', () => {
    expect(battleFramesPerSecond(0)).toBe(10);
    expect(battleFramePeriodMs(0)).toBe(100);
    expect(gameSpeedFactor(0)).toBe(0.5);
    expect(battleFramesPerSecond(97)).toBe(30);
    expect(battleFramePeriodMs(97)).toBe(33);
    expect(gameSpeedFactor(97)).toBeCloseTo(1.5, 1);
  });
});
