import type { Kind } from '../data/gamedata';
import { SELECT_KEYS } from './selection-groups';

/** What the battle's chord hotkeys do; the key table below only maps keys onto these. */
export interface BattleKeyActions {
  /** Selects all our units of a kind, those in view or (`everywhere`) on the whole map; adds, never deselects. */
  selectKind(kind: Kind, everywhere: boolean): void;
  /** Selects all our units on the map; adds, never deselects. */
  selectAll(): void;
  /** Selects all our units in view; adds, never deselects. */
  selectVisible(): void;
  assignGroup(n: number): void;
  /** Adds a group's units to the selection; the group stays as it is. */
  addGroupToSelection(n: number): void;
  recallGroup(n: number): void;
  /** Flips which of our units are selected, those in view or (`everywhere`) all. */
  invertSelection(everywhere: boolean): void;
  /** Selects the previous (-1) or next (+1) soldier. */
  selectSoldier(dir: 1 | -1): void;
  /** Centres the camera on the previous (-1) or next (+1) soldier. */
  centreOnSoldier(dir: 1 | -1): void;
  savePosition(n: number): void;
  recallPosition(n: number): void;
  toggleCentreView(): void;
  toggleFormation(): void;
}

/** F2..F8 are the map position slots. */
export const POSITION_SLOTS = [2, 3, 4, 5, 6, 7, 8] as const;

/**
 * The chord table of the battle (see `bindKeyChords`), from the original's
 * help text. A feature that adds hotkeys adds its own table next to this one
 * rather than reusing these chords.
 */
export function battleKeyChords(
  a: BattleKeyActions
): Record<string, (e: KeyboardEvent) => void> {
  // Once per press, as the original latches the key: a repeat would flip back.
  const invert = (everywhere: boolean) => (e: KeyboardEvent) => {
    if (!e.repeat) a.invertSelection(everywhere);
  };
  const chords: Record<string, (e: KeyboardEvent) => void> = {
    // Shift plays no part in these two.
    'ctrl+a': () => a.selectAll(),
    'ctrl+shift+a': () => a.selectAll(),
    'ctrl+v': () => a.selectVisible(),
    'ctrl+shift+v': () => a.selectVisible(),
    'ctrl+backspace': invert(false),
    'ctrl+shift+backspace': invert(true),
    'ctrl+arrowleft': () => a.selectSoldier(-1),
    'ctrl+arrowright': () => a.selectSoldier(1),
    'ctrl+arrowup': () => a.centreOnSoldier(-1),
    'ctrl+arrowdown': () => a.centreOnSoldier(1),
    tab: () => a.toggleCentreView(),
    space: () => a.toggleFormation(),
  };
  for (const [letter, kind] of Object.entries(SELECT_KEYS)) {
    chords[`ctrl+${letter}`] = () => a.selectKind(kind, false);
    chords[`ctrl+shift+${letter}`] = () => a.selectKind(kind, true);
  }
  for (let n = 0; n <= 9; n++) {
    chords[`ctrl+${n}`] = () => a.assignGroup(n);
    // Ctrl is tested before Shift, so with both the group is assigned.
    chords[`ctrl+shift+${n}`] = () => a.assignGroup(n);
    chords[`shift+${n}`] = () => a.addGroupToSelection(n);
    chords[`${n}`] = () => a.recallGroup(n);
  }
  for (const n of POSITION_SLOTS) {
    chords[`ctrl+f${n}`] = () => a.savePosition(n);
    chords[`f${n}`] = () => a.recallPosition(n);
  }
  return chords;
}
