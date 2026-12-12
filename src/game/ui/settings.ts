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
export const DEFAULT_SLIDERS = [50, 50, 50, 97, 50, 50, 50];

/**
 * The Options screen's settings: the EXE's sliders, and whether the game
 * autosaves into slot 0 (the remake's own option, as autosaving is).
 */
export interface Settings {
  sliders: number[];
  autosave: boolean;
}
export const defaultSettings = (): Settings => ({
  sliders: [...DEFAULT_SLIDERS],
  autosave: true,
});

const KEY = 'drotr:settings';

const isSliders = (v: unknown): v is number[] =>
  Array.isArray(v) &&
  v.length === SLIDERS.length &&
  v.every((n) => typeof n === 'number');

/** The stored settings. Settings stored before the Autosave option (the sliders alone) autosave. */
export function loadSettings(storage: Storage = localStorage): Settings {
  try {
    const v: unknown = JSON.parse(storage.getItem(KEY) ?? 'null');
    if (isSliders(v)) return { sliders: v, autosave: true };
    if (v && typeof v === 'object') {
      const { sliders, autosave } = v as Partial<Settings>;
      if (isSliders(sliders)) {
        return {
          sliders,
          autosave: typeof autosave === 'boolean' ? autosave : true,
        };
      }
    }
  } catch {
    // Unreadable settings: fall back to the defaults.
  }
  return defaultSettings();
}

export function saveSettings(v: Settings, storage: Storage = localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(v));
  } catch {
    // Storage unavailable: the settings stay for this session only.
  }
}

/** Brightness, colour and contrast sliders as a CSS filter over the 640x480 screen. */
export const cssFilter = (s: number[]) =>
  `brightness(${0.5 + s[2] / 100}) saturate(${s[3] / 97}) contrast(${0.5 + s[4] / 100})`;
