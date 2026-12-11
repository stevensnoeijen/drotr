import { rect, type Rect } from '~/engine/assets/art-library';

import type { Art, ArtName } from '../data/assets';
import { menuLayout } from '../data/menu-layout';

/**
 * The game draws its own cursor sprite at the mouse position (top-left =
 * hotspot unless offset): menus FUN_00420b30 (MENU.ART, where each edition
 * puts it: English 0x13b,0x1e0, 38x38, from `menu-layout.json`),
 * council FUN_00440f44 (COUNCIL.ART 0x208,0x1e0, 40x40), battle FUN_00451fd0
 * (BATTLE.ART: sword 0xf0,0xe60 39x39; attack = pointing sword 0xf0,0xf8f
 * 27x27; red X 0xf0,0xfaa-0x10f,0xfcd drawn at mouse-16/-17 for a spot units
 * can't reach; move target 0xf0,0xfcd-0x108,0xfe5 drawn at mouse-12;
 * over our own gate with nothing selected, red gate arrows 40x40: open
 * 0x12c,0xe60 while it is shut, close 0x63,0xe99 while it is open).
 */
export const CURSORS = {
  menu: {
    sheet: 'menu',
    src: rect(0x13b, 0x1e0, 0x13b + 0x26, 0x1e0 + 0x26),
    hx: 0,
    hy: 0,
  },
  council: {
    sheet: 'council',
    src: rect(0x208, 0x1e0, 0x208 + 0x28, 0x1e0 + 0x28),
    hx: 0,
    hy: 0,
  },
  // Over a movement target.
  councilTarget: {
    sheet: 'council',
    src: rect(0x262, 0x45a, 0x262 + 30, 0x45a + 30),
    hx: 15,
    hy: 15,
  },
  battle: {
    sheet: 'battle',
    src: rect(0xf0, 0xe60, 0xf0 + 0x27, 0xe60 + 0x27),
    hx: 0,
    hy: 0,
  },
  // Pointing sword (LAB_00452827).
  attack: {
    sheet: 'battle',
    src: rect(0xf0, 0xf8f, 0xf0 + 0x1b, 0xf8f + 0x1b),
    hx: 0,
    hy: 0,
  },
  // Red X: can't go there, or can't attack that.
  blocked: {
    sheet: 'battle',
    src: rect(0xf0, 0xfaa, 0x10f, 0xfcd),
    hx: 16,
    hy: 17,
  },
  move: {
    sheet: 'battle',
    src: rect(0xf0, 0xfcd, 0x108, 0xfe5),
    hx: 12,
    hy: 12,
  },
  // Red arrows swinging apart: a click opens this shut gate.
  gateOpen: {
    sheet: 'battle',
    src: rect(0x12c, 0xe60, 0x12c + 0x28, 0xe60 + 0x28),
    hx: 0,
    hy: 0,
  },
  // Red arrows curving together: a click shuts this open gate.
  gateClose: {
    sheet: 'battle',
    src: rect(0x63, 0xe99, 0x63 + 0x28, 0xe99 + 0x28),
    hx: 0,
    hy: 0,
  },
} satisfies Record<
  string,
  { sheet: ArtName; src: Rect; hx: number; hy: number }
>;
export type CursorName = keyof typeof CURSORS;

/** Cursor scale: the 640x480 screen's, capped where browsers cap cursors (128 px). */
export const cursorScale = (scale: number) =>
  Math.max(1, Math.min(scale, 128 / 40));

/** Per loaded art (a language switch loads new art, and so new cursors). */
const caches = new WeakMap<Art, Map<string, string>>();

/** CSS `cursor` value for one of the game's cursors, scaled like the 640x480 screen. */
export function cursorCss(art: Art, name: CursorName, scale = 1): string {
  const s = cursorScale(scale);
  const key = `${name}@${s.toFixed(2)}`;
  let cache = caches.get(art);
  if (!cache) caches.set(art, (cache = new Map()));
  let v = cache.get(key);
  if (!v) {
    const c = CURSORS[name];
    const from = name === 'menu' ? rect(...menuLayout().cursor) : c.src;
    const src = art.crop(c.sheet, from);
    const out = document.createElement('canvas');
    out.width = Math.round(from.w * s);
    out.height = Math.round(from.h * s);
    const ctx = out.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(src, 0, 0, out.width, out.height);
    v = `url(${out.toDataURL()}) ${Math.round(c.hx * s)} ${Math.round(c.hy * s)}, auto`;
    cache.set(key, v);
  }
  return v;
}
