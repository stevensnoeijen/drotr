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

/** Largest slider value (0x61); the Options sliders run 0..97. */
export const SLIDER_MAX = 97;
/** Battle frames a second at the default Game speed slider (period 50 ms). */
export const NORMAL_BATTLE_FPS = 20;

/**
 * Battle frames a second for the Game speed slider (FUN_00421320 at 0x421320):
 * `trunc(10 + slider * 20/97)`, so 10 at the left end, 20 in the middle (the
 * default) and 30 at the right end. The EXE then sets the frame period to
 * `1000 / fps` ms, which FUN_0044f530 waits out between battle frames.
 */
export const battleFramesPerSecond = (slider: number): number =>
  Math.trunc(10 + (slider * 20) / SLIDER_MAX + 1e-9);

/** Milliseconds between battle frames (DAT_00492230): 50 at the default speed. */
export const battleFramePeriodMs = (slider: number): number =>
  Math.trunc(1000 / battleFramesPerSecond(slider));

/** Game time passes at this many times the default speed: 0.5 to 1.5. */
export const gameSpeedFactor = (slider: number): number =>
  1000 / battleFramePeriodMs(slider) / NORMAL_BATTLE_FPS;

/**
 * The Options screen's settings: the EXE's sliders, and the remake's own two
 * options: whether the game autosaves into slot 0, and whether the pixel art
 * is smoothed (Enhanced graphics, beta).
 */
export interface Settings {
  sliders: number[];
  autosave: boolean;
  enhancedGraphics: boolean;
}
export const defaultSettings = (): Settings => ({
  sliders: [...DEFAULT_SLIDERS],
  autosave: true,
  enhancedGraphics: false,
});

const KEY = 'drotr:settings';

const isSliders = (v: unknown): v is number[] =>
  Array.isArray(v) &&
  v.length === SLIDERS.length &&
  v.every((n) => typeof n === 'number');

/**
 * The stored settings. Settings stored before the Autosave option (the sliders
 * alone) autosave, and those stored before the Enhanced graphics option have it off.
 */
export function loadSettings(storage: Storage = localStorage): Settings {
  try {
    const v: unknown = JSON.parse(storage.getItem(KEY) ?? 'null');
    if (isSliders(v))
      return { sliders: v, autosave: true, enhancedGraphics: false };
    if (v && typeof v === 'object') {
      const { sliders, autosave, enhancedGraphics } = v as Partial<Settings>;
      if (isSliders(sliders)) {
        return {
          sliders,
          autosave: typeof autosave === 'boolean' ? autosave : true,
          enhancedGraphics: enhancedGraphics === true,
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
