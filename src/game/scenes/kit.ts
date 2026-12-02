import { Container, Rectangle } from 'pixi.js';

import { rect, type Rect } from '~/engine/assets/art-library';
import { artImage } from '~/engine/ui/art-image';
import { ArtButton, type ArtButtonOptions } from '~/engine/ui/art-button';
import { BitmapText, type TextOptions } from '~/engine/ui/bitmap-text';

import { audio, SFX } from '../audio/sounds';
import type { Art, ArtName } from '../data/assets';
import { ANTQUA, CELL } from '../ui/fonts';

/** The original screen size. */
export const SCREEN = { width: 640, height: 480 } as const;

/** OK and Cancel of the Options and Load/Save panels (MENU.ART, from their FUN_0045db60 calls). */
export const OK = {
  normal: rect(0x70, 0x38a, 0xd9, 0x3ba),
  hover: rect(0x1fd, 0x1e0, 0x266, 0x210),
};
export const CANCEL = {
  normal: rect(0x70, 0x3d3, 0xd9, 0x403),
  hover: rect(0x1fd, 0x211, 0x266, 0x241),
};

/** A MENU.ART (or other sheet) image at (x, y). */
export const image = (
  art: Art,
  src: Rect,
  x = 0,
  y = 0,
  sheet: ArtName = 'menu'
) => artImage(art, sheet, src, x, y);

/** A menu button with the menu click sound. */
export const menuButton = (
  art: Art,
  o: Omit<ArtButtonOptions<ArtName>, 'art' | 'sheet'> & { sheet?: ArtName }
) =>
  new ArtButton<ArtName>({
    art,
    sheet: 'menu',
    sound: () => audio.play(SFX.menuClick),
    ...o,
  });

/**
 * Game text at (x, y) as the EXE draws it: Antqua at the normal cell, white
 * with a black shadow (other colours have none).
 */
export function gameText(
  text: string,
  x: number,
  y: number,
  o: Partial<Omit<TextOptions, 'font'>> = {}
) {
  const color = o.color ?? '#ffffff';
  const t = new BitmapText(text, {
    font: ANTQUA,
    cell: CELL.normal,
    shadow: color === '#ffffff',
    ...o,
    color,
  });
  t.position.set(x, y);
  return t;
}

/** An invisible clickable area. */
export function hitZone(x: number, y: number, w: number, h: number) {
  const z = new Container();
  z.hitArea = new Rectangle(x, y, w, h);
  z.eventMode = 'static';
  z.cursor = 'pointer';
  return z;
}

/** Whether a key is one of those that skip or confirm in the EXE's screens. */
export const isSkipKey = (key: string) =>
  key === ' ' || key === 'Enter' || key === 'Escape';
