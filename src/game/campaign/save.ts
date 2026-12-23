import { withCountedDamage } from './construction';
import { withKnownLand } from './known-land';
import { withLevels } from './levels';
import type { GameState } from './state';
import { withUnitConditions } from './unit-condition';

/**
 * Save games live in localStorage: 8 slots, as the Load panel in MENU.ART
 * has 8. With the Autosave option on, slot 0 holds the autosave (a design
 * choice: the EXE never autosaves), so a manual save goes in slots 1 to 7;
 * with it off, slot 0 takes manual saves like any other slot.
 */
export const SLOTS = 8;
export const AUTOSAVE_SLOT = '0';
const KEY = 'drotr:save:';
/** Where the autosave lived before it moved into slot 0. */
const OLD_AUTOSAVE = 'auto';
export interface SaveInfo {
  slot: string;
  name: string;
  savedAt: string;
  state: GameState;
  /** Made in the Save panel. Unset on the autosave, and on saves from before this flag (slot 0 then only held autosaves). */
  manual?: boolean;
}

/** Whether a save is the autosave: slot 0, not made in the Save panel. */
export const isAutosave = (s: SaveInfo | null) =>
  !!s && s.slot === AUTOSAVE_SLOT && !s.manual;

/** Writes a save; the save as written, or null when storage refused it. */
export function writeSave(
  slot: string,
  name: string,
  state: GameState,
  storage: Storage = localStorage,
  manual = false
): SaveInfo | null {
  const save: SaveInfo = {
    slot,
    name,
    savedAt: new Date().toISOString(),
    state,
    ...(manual && { manual }),
  };
  try {
    storage.setItem(KEY + slot, JSON.stringify(save));
    return save;
  } catch {
    return null;
  }
}

const autosaveListeners = new Set<(savedAt: string) => void>();
let lastAutosave: string | null = null;

/**
 * Writes the autosave into slot 0, and tells whoever listens for it (the
 * autosave indicator). A manual save in slot 0 moves out first; with no
 * free slot for it, nothing is written, so no manual save is lost.
 */
export function writeAutosave(
  name: string,
  state: GameState,
  storage: Storage = localStorage
) {
  if (!freeAutosaveSlot(storage)) return null;
  const save = writeSave(AUTOSAVE_SLOT, name, state, storage);
  if (save) {
    lastAutosave = save.savedAt;
    autosaveListeners.forEach((l) => l(save.savedAt));
  }
  return save;
}

/** Calls `listener` with the time of every autosave written from now on; returns the call that stops it. */
export function onAutosave(listener: (savedAt: string) => void) {
  autosaveListeners.add(listener);
  return () => {
    autosaveListeners.delete(listener);
  };
}

/** When the last autosave of this page was written, or null before the first. */
export const lastAutosaveAt = () => lastAutosave;
export function readSave(
  slot: string,
  storage: Storage = localStorage
): SaveInfo | null {
  try {
    const raw = storage.getItem(KEY + slot);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveInfo;
    return s.state?.version === 1
      ? {
          ...s,
          state: withUnitConditions(
            withKnownLand(withCountedDamage(withLevels(s.state)))
          ),
        }
      : null;
  } catch {
    return null;
  }
}
export const listSaves = (storage: Storage = localStorage) =>
  Array.from({ length: SLOTS }, (_, i) => readSave(String(i), storage));
export const hasAnySave = (storage: Storage = localStorage) =>
  listSaves(storage).some(Boolean);

/** When a save was made, date and time ("11 Dec 14:05"), in the player's own time zone. */
export const savedWhen = (savedAt: string) => {
  const d = new Date(savedAt);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * The slot a manual save takes by default: the first empty one after the
 * autosave (from slot 0 when `withSlot0`, the Autosave option off), else slot 1.
 */
export const nextFreeSlot = (
  saves: readonly (SaveInfo | null)[],
  withSlot0 = false
) => {
  const i = saves.findIndex((s, i) => (withSlot0 || i > 0) && !s);
  return i >= 0 ? i : 1;
};

/** Writes a save as it was read, with only its slot changed (its name and time stay). */
const moveSave = (s: SaveInfo, slot: string, storage: Storage) =>
  storage.setItem(KEY + slot, JSON.stringify({ ...s, slot }));

/**
 * Moves an autosave from before slot 0 held it (the separate `auto` entry)
 * into slot 0, once. A manual save in slot 0 first moves to the first free
 * slot from 1 to 7; with none free it stays and the old autosave is dropped.
 */
export function migrateAutosave(storage: Storage = localStorage) {
  try {
    if (storage.getItem(KEY + OLD_AUTOSAVE) === null) return;
    const auto = readSave(OLD_AUTOSAVE, storage);
    const manual = readSave(AUTOSAVE_SLOT, storage);
    const free = listSaves(storage).findIndex((s, i) => i > 0 && !s);
    if (auto && (!manual || free > 0)) {
      if (manual) moveSave(manual, String(free), storage);
      try {
        moveSave(auto, AUTOSAVE_SLOT, storage);
      } catch (e) {
        // Leave slot 0 as it was; the move is tried again next time.
        if (manual) storage.removeItem(KEY + String(free));
        throw e;
      }
    }
    storage.removeItem(KEY + OLD_AUTOSAVE);
  } catch {
    // Storage unavailable or full: the old autosave stays where it is.
  }
}

/**
 * Makes slot 0 ready for the autosave (when the Autosave option is turned
 * on): a manual save there moves to the first free slot from 1 to 7.
 * Whether slot 0 is free for the autosave now; false when the manual save
 * had nowhere to go, or storage refused the move.
 */
export function freeAutosaveSlot(storage: Storage = localStorage) {
  try {
    const s = readSave(AUTOSAVE_SLOT, storage);
    if (!s?.manual) return true;
    const free = listSaves(storage).findIndex((x, i) => i > 0 && !x);
    if (free < 0) return false;
    moveSave(s, String(free), storage);
    storage.removeItem(KEY + AUTOSAVE_SLOT);
    return true;
  } catch {
    return false;
  }
}

/** The autosave the page starts with: slot 0, after moving an older autosave there. */
export function readAutosave(storage: Storage = localStorage) {
  migrateAutosave(storage);
  const s = readSave(AUTOSAVE_SLOT, storage);
  return isAutosave(s) ? s : null;
}

/**
 * Whether the main menu's Save item is enabled (the EXE's own flag,
 * DAT_005eb694): only once a game was started, continued or loaded since the
 * page opened, and that game is not over. An autosave left by an earlier
 * session can be continued or loaded but not saved.
 */
export const canSaveGame = (started: boolean, game: GameState | null) =>
  started && !!game && !game.outcome;
