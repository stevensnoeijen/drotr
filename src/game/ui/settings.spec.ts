import { describe, expect, it } from 'vitest';

import {
  cssFilter,
  DEFAULT_SETTINGS,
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
  it('start at the DRACULA.CFG defaults', () => {
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS);
  });

  it('round-trip through storage', () => {
    const storage = memory();
    saveSettings([1, 2, 3, 4, 5, 6, 7], storage);
    expect(loadSettings(storage)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('ignore stored values of the wrong shape', () => {
    const storage = memory();
    storage.setItem('drotr:settings', '[1,2]');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
    storage.setItem('drotr:settings', '{oops');
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS);
  });

  it('leave the picture unchanged at the defaults', () => {
    expect(cssFilter(DEFAULT_SETTINGS)).toBe(
      'brightness(1) saturate(1) contrast(1)'
    );
  });
});
