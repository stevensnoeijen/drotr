import { describe, expect, it } from 'vitest';

import {
  cssFilter,
  DEFAULT_SLIDERS,
  defaultSettings,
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
    });
  });

  it('round-trip through storage', () => {
    const storage = memory();
    saveSettings({ sliders: [1, 2, 3, 4, 5, 6, 7], autosave: false }, storage);
    expect(loadSettings(storage)).toEqual({
      sliders: [1, 2, 3, 4, 5, 6, 7],
      autosave: false,
    });
  });

  it('read the sliders stored before the Autosave option, with autosave on', () => {
    const storage = memory();
    storage.setItem('drotr:settings', '[1,2,3,4,5,6,7]');
    expect(loadSettings(storage)).toEqual({
      sliders: [1, 2, 3, 4, 5, 6, 7],
      autosave: true,
    });
    storage.setItem('drotr:settings', '{"sliders":[1,2,3,4,5,6,7]}');
    expect(loadSettings(storage).autosave).toBe(true);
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
});
