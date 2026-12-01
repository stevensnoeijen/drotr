/** Seven sliders, same count and defaults as DRACULA.CFG (7 x uint32: 50,50,50,97,50,50,50; FUN_00420bf0). */
export const SLIDERS = [
  'SFX',
  'CD-Audio',
  'Brightness',
  'Colour',
  'Contrast',
  'Game speed',
  'Scroll speed',
] as const;
export const DEFAULT_SETTINGS = [50, 50, 50, 97, 50, 50, 50];

const KEY = 'drotr:settings';

export function loadSettings(storage: Storage = localStorage): number[] {
  try {
    const v: unknown = JSON.parse(storage.getItem(KEY) ?? 'null');
    if (
      Array.isArray(v) &&
      v.length === SLIDERS.length &&
      v.every((n) => typeof n === 'number')
    ) {
      return v;
    }
  } catch {
    // Unreadable settings: fall back to the defaults.
  }
  return [...DEFAULT_SETTINGS];
}

export function saveSettings(v: number[], storage: Storage = localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(v));
  } catch {
    // Storage unavailable: the settings stay for this session only.
  }
}

/** Brightness, colour and contrast sliders as a CSS filter over the 640x480 screen. */
export const cssFilter = (s: number[]) =>
  `brightness(${0.5 + s[2] / 100}) saturate(${s[3] / 97}) contrast(${0.5 + s[4] / 100})`;
