/** Seven sliders, same count and defaults as DRACULA.CFG (7 x uint32: 50,50,50,97,50,50,50; FUN_00420bf0). */
export const SLIDERS = ['SFX', 'CD-Audio', 'Brightness', 'Colour', 'Contrast', 'Game speed', 'Scroll speed'] as const;
export const DEFAULT_SETTINGS = [50, 50, 50, 97, 50, 50, 50];
const KEY = 'dracula-rea-trial:settings';
export function loadSettings(): number[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (Array.isArray(v) && v.length === 7) return v; } catch { /* fall through to defaults */ }
  return [...DEFAULT_SETTINGS];
}
export function saveSettings(v: number[]) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage unavailable: settings stay for this session */ } }
export const cssFilter = (s: number[]) => `brightness(${0.5 + s[2] / 100}) saturate(${s[3] / 97}) contrast(${0.5 + s[4] / 100})`;
