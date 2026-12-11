import { withLevels } from './levels';
import type { GameState } from './state';

/** Save games live in localStorage: 8 slots (the Load panel in MENU.ART has 8) plus an autosave. */
export const SLOTS = 8;
const KEY = 'drotr:save:';
export interface SaveInfo {
  slot: string;
  name: string;
  savedAt: string;
  state: GameState;
}

export function writeSave(
  slot: string,
  name: string,
  state: GameState,
  storage: Storage = localStorage
) {
  try {
    storage.setItem(
      KEY + slot,
      JSON.stringify({
        slot,
        name,
        savedAt: new Date().toISOString(),
        state,
      } satisfies SaveInfo)
    );
    return true;
  } catch {
    return false;
  }
}
export function readSave(
  slot: string,
  storage: Storage = localStorage
): SaveInfo | null {
  try {
    const raw = storage.getItem(KEY + slot);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveInfo;
    return s.state?.version === 1 ? { ...s, state: withLevels(s.state) } : null;
  } catch {
    return null;
  }
}
export const listSaves = (storage: Storage = localStorage) =>
  Array.from({ length: SLOTS }, (_, i) => readSave(String(i), storage));
export const hasAnySave = (storage: Storage = localStorage) =>
  !!readSave('auto', storage) || listSaves(storage).some(Boolean);

/**
 * Whether the main menu's Save item is enabled (the EXE's own flag,
 * DAT_005eb694): only once a game was started, continued or loaded since the
 * page opened, and that game is not over. An autosave left by an earlier
 * session can be continued or loaded but not saved.
 */
export const canSaveGame = (started: boolean, game: GameState | null) =>
  started && !!game && !game.outcome;
