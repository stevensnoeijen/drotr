import { Container, Graphics } from 'pixi.js';

import { rect } from '~/engine/assets/art-library';
import { glyphLine } from '~/engine/ui/glyph-font';
import { Scene } from '~/engine/ui/scene';

import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import {
  CLIP,
  CREDITS_FONT,
  creditsScroll,
  LINE_H,
  lineY,
  TEXT_X,
  VISIBLE_LINES,
} from './credits-font';
import { image, isSkipKey } from './kit';

export interface CreditsOptions {
  art: Art;
  gd: GameData;
  onClose: () => void;
}

/**
 * Credits as the EXE runs them (menu item 5 in FUN_0041e610): CREDITS.ART
 * is the background and the 194 credit lines (pointer table 0x46b978) scroll
 * up over it in the bitmap font stored under the picture. The screen closes
 * on a click, Space, Enter or Esc, or by itself once the last line is gone.
 */
export function creditsScene(o: CreditsOptions): Scene {
  const scene = new Scene('credits');
  const v = scene.view;
  const lines = o.gd.text.credits;
  v.addChild(image(o.art, rect(0, 0, 640, 480), 0, 0, 'credits'));
  const text = new Container();
  const clip = new Graphics()
    .rect(0, CLIP.top, 640, CLIP.bottom - CLIP.top)
    .fill(0xffffff);
  text.mask = clip;
  v.addChild(text, clip);

  // Lines are built when they come into view and dropped when they leave.
  const shown = new Map<number, Container>();
  let elapsed = 0;
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    o.onClose();
  };
  const draw = () => {
    const { scroll, first, done } = creditsScroll(elapsed);
    if (done) return close();
    const last = Math.min(lines.length, first + VISIBLE_LINES);
    for (const [i, c] of shown) {
      if (i < first || i >= last) {
        c.destroy({ children: true });
        shown.delete(i);
      }
    }
    for (let i = first; i < last; i++) {
      let c = shown.get(i);
      if (!c) {
        c = glyphLine(CREDITS_FONT, lines[i] ?? '', (g) =>
          o.art.texture('credits', rect(g.x, g.y, g.x + g.w, g.y + LINE_H))
        );
        c.x = TEXT_X;
        text.addChild(c);
        shown.set(i, c);
      }
      c.y = lineY(i, scroll);
    }
  };
  draw();
  scene.onTick((dt) => {
    elapsed += dt;
    draw();
  });

  // Anywhere on the screen closes it.
  v.eventMode = 'static';
  v.cursor = 'pointer';
  v.on('pointertap', close);
  scene.onKey((e) => {
    if (!isSkipKey(e.key)) return false;
    close();
    return true;
  });
  scene.action('close', close);
  return scene;
}
