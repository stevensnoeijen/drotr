import { Sprite } from 'pixi.js';

import type { ArtLibrary, Rect } from '../assets/art-library';

/** A sprite of one rectangle of an art sheet, placed at (x, y) on the stage. */
export function artImage<N extends string>(
  art: ArtLibrary<N>,
  sheet: N,
  src: Rect,
  x = 0,
  y = 0
): Sprite {
  const s = new Sprite(art.texture(sheet, src));
  s.position.set(x, y);
  return s;
}
