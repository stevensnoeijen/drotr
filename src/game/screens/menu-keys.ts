/**
 * The selected line of the main menu and its dialog, moved by the keyboard as the EXE does (FUN_0041e610 with
 * FUN_004209d0 and FUN_00420a40 for the main menu, FUN_0041fe40 for the Engage dialog, FUN_0041f1c0 and
 * FUN_0041f570 for the slots of Load and Save).
 */

/** The next line below `sel` that can be chosen, or `sel` where there is none (Down, Tab). */
export function stepDown(
  sel: number,
  count: number,
  enabled: (i: number) => boolean = () => true
): number {
  for (let i = sel + 1; i < count; i++) if (enabled(i)) return i;
  return sel;
}

/** The next line above `sel` that can be chosen, or `sel` where there is none (Up, Shift+Tab). */
export function stepUp(
  sel: number,
  enabled: (i: number) => boolean = () => true
): number {
  for (let i = sel - 1; i >= 0; i--) if (enabled(i)) return i;
  return sel;
}

/** How the keys move a selection, or none: arrows and Tab step, Home and End go to the ends. */
export type Move = 'up' | 'down' | 'first' | 'last';

/** The move a key press makes (the Tab key goes down, with Shift up), if any. */
export function moveOf(
  e: Pick<KeyboardEvent, 'key' | 'shiftKey'>
): Move | null {
  switch (e.key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'Tab':
      return e.shiftKey ? 'up' : 'down';
    case 'Home':
      return 'first';
    case 'End':
      return 'last';
    default:
      return null;
  }
}

/** The letters of the main menu, which select Engage, Load, Save, Introduction, Options, Credits and Exit. */
export const MENU_LETTERS = ['e', 'l', 's', 'i', 'o', 'c', 'x'] as const;

/** The EXE's keys work with no modifier held; with one the browser's own shortcut (Ctrl+S, Ctrl+L...) is meant. */
export const noModifier = (e: KeyboardEvent): boolean =>
  !(e.ctrlKey || e.altKey || e.metaKey);

/** Whether the key goes to a text field or a list (the language picker) that has the focus. */
export const typing = (e: KeyboardEvent): boolean =>
  !!(e.target as HTMLElement | null)?.closest?.('input, select, textarea');

/** The EXE moves a held arrow key on every 200 ms (0xc8); a repeat from the browser comes faster. */
export const REPEAT_MS = 200;
