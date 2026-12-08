import { assetUrl } from './assets';

/** A rect in a sheet as `[x0, y0, x1, y1]` (x1, y1 exclusive). */
export type Rect4 = [number, number, number, number];

/** A button's art: as drawn on the panel, and under the mouse. */
export interface ButtonArt {
  normal: Rect4;
  hover: Rect4;
}

/**
 * Where the menu screens find their pieces in MENU.ART
 * (`menu-layout.json`, written per language by `npm run assets` from that
 * edition's DRACULA.EXE, as each edition lays MENU.ART out its own way).
 */
export interface MenuLayout {
  /** Main menu items: where each is drawn, and its hover, pressed and (Load, Save) disabled image. */
  items: {
    x: number;
    y: number;
    hover: Rect4;
    pressed: Rect4;
    disabled?: Rect4;
  }[];
  /** Continue / New game / Cancel dialog: its panel, and each choice's offset into it and hover image. */
  engage: {
    panel: Rect4;
    choices: { x: number; y: number; hover: Rect4 }[];
  };
  cursor: Rect4;
  options: {
    panel: Rect4;
    ok: ButtonArt;
    cancel: ButtonArt;
    defaults: ButtonArt;
    knob: Rect4;
    knobPressed: Rect4;
  };
  loadSave: {
    panel: Rect4;
    ok: ButtonArt;
    cancel: ButtonArt;
    /** Drawn over the panel on the Save screen. */
    saveTitle: Rect4;
  };
}

let layout: MenuLayout | undefined;

/** Loads the menu layout for the current asset language; call again after switching it. */
export async function loadMenuLayout(): Promise<void> {
  const response = await fetch(assetUrl('menu-layout.json'));
  if (!response.ok) {
    throw new Error(`menu-layout.json: HTTP ${response.status}`);
  }
  layout = (await response.json()) as MenuLayout;
}

/** The loaded menu layout. */
export function menuLayout(): MenuLayout {
  if (!layout) throw new Error('menu-layout.json is not loaded');
  return layout;
}

/** Sets the layout directly (tests). */
export function setMenuLayout(value: MenuLayout): void {
  layout = value;
}
