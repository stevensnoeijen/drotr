import { BlurFilter, Container, Graphics, Sprite, Text } from 'pixi.js';

import { rect } from '~/engine/assets/art-library';
import { Dialog, paragraph, type Span } from '~/engine/ui/dialog';
import { Scene } from '~/engine/ui/scene';

import { audio, SFX } from '../audio/sounds';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import type { Screen } from '../screens/screen';
import { FONT } from '../ui/fonts';
import { hitZone, image, SCREEN } from './kit';

type MenuItem = GameData['menu'][number];

/** Left edge and width of the menu's pointer bands. */
export const BAND_X = 90;
export const BAND_W = 200;

/**
 * The vertical band each menu item answers to: FUN_0041e610 picks the item by
 * horizontal band, split halfway between neighbouring items (no dead gaps),
 * with 6 px above the first and below the last. The image rects only say
 * what to draw.
 */
export function menuBands(menu: MenuItem[]): { top: number; bottom: number }[] {
  const h = (m: MenuItem) => m.hover[3] - m.hover[1];
  return menu.map((m, i) => {
    const prev = menu[i - 1];
    const next = menu[i + 1];
    const top = prev ? (prev.y + h(prev) + m.y) / 2 : m.y - 6;
    const bottom = next ? (m.y + h(m) + next.y) / 2 : m.y + h(m) + 6;
    return { top, bottom };
  });
}

/**
 * The image drawn over item `m`: hover = the first column (0x46fd30),
 * pressed = the second column, +194 px (0x46fe10, drawn on click),
 * disabled = the third (0x46fda0).
 */
export function itemImage(
  m: MenuItem,
  state: 'hover' | 'pressed' | 'disabled'
) {
  const [l, t, r, b] = m.hover;
  if (state === 'disabled') {
    const [dl, dt, dr, db] = m.disabled;
    return rect(dl, dt, dr, db);
  }
  const dx = state === 'pressed' ? 194 : 0;
  return rect(l + dx, t, r + dx, b);
}

export interface MainMenuOptions {
  art: Art;
  gd: GameData;
  /** A campaign is running (Save and the Engage dialog). */
  hasGame: boolean;
  /** Some save exists (Load). */
  canLoad: boolean;
  go: (s: Screen) => void;
  onNew: () => void;
  onContinue: () => void;
  /** Leaves the game (after asking). */
  onExit: () => void;
}

/** Continue / New game / Cancel dialog (FUN_00420230): background 0x46fe80 centred, hover strips 0x46fe90 at the offsets in 0x46ff30 / 0x46ff40. */
const ENGAGE = {
  w: 0xe1,
  h: 0x9a,
  stripX: 42,
  stripY: [18, 61, 99],
  stripW: 142,
  stripH: 36,
};

/** Main menu (FUN_00420230 case 0): MENU.ART background, per-item hover image at the positions from 0x46fef0/0x46ff10. */
export function mainMenuScene(o: MainMenuOptions): Scene {
  const { art, gd } = o;
  const scene = new Scene('menu');
  const v = scene.view;
  v.addChild(image(art, rect(0, 0, 640, 480)));

  const enabled = (i: number) =>
    i === 1 ? o.canLoad : i === 2 ? o.hasGame : true;
  let engage: Container | null = null;
  let about: Dialog | null = null;
  const actions: (() => void)[] = [
    () => (o.hasGame ? openEngage() : o.onNew()),
    () => o.go('load'),
    () => o.go('save'),
    () => o.go('intro'),
    () => o.go('options'),
    () => o.go('credits'),
    () => o.onExit(),
  ];
  const choose = (i: number) => {
    if (!enabled(i) || engage || about) return;
    audio.play(i === 6 ? SFX.menuBack : SFX.menuClick);
    actions[i]();
  };

  const bands = menuBands(gd.menu);
  gd.menu.forEach((m, i) => {
    const overlay = new Sprite(art.texture('menu', itemImage(m, 'hover')));
    overlay.position.set(m.x, m.y);
    let over = false;
    let down = false;
    const refresh = () => {
      const state = !enabled(i) ? 'disabled' : down ? 'pressed' : 'hover';
      overlay.texture = art.texture('menu', itemImage(m, state));
      overlay.visible = over || !enabled(i);
    };
    refresh();
    const { top, bottom } = bands[i];
    const zone = hitZone(BAND_X, top, BAND_W, bottom - top);
    zone.cursor = enabled(i) ? 'pointer' : 'default';
    zone.on('pointerover', () => {
      over = true;
      if (enabled(i)) audio.play(SFX.menuHover);
      refresh();
    });
    zone.on('pointerout', () => {
      over = false;
      down = false;
      refresh();
    });
    zone.on('pointerdown', () => {
      down = enabled(i);
      refresh();
    });
    zone.on('pointerup', () => {
      down = false;
      refresh();
    });
    zone.on('pointertap', () => choose(i));
    v.addChild(overlay, zone);
    scene.action(`item:${i}`, () => choose(i));
    scene.region(`menu-${i}`, () => ({
      x: BAND_X,
      y: top,
      w: BAND_W,
      h: bottom - top,
    }));
  });

  const title = remakeTitle();
  v.addChild(title);
  scene.region('remake-title', () => {
    const b = title.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });

  const chip = disclaimerChip(() => openAbout());
  v.addChild(chip);
  scene.region('disclaimer', () => {
    const b = chip.getBounds();
    return { x: b.x, y: b.y, w: b.width, h: b.height };
  });

  const openAbout = () => {
    if (about) return;
    about = disclaimerDialog(() => closeAbout());
    v.addChild(about);
  };
  const closeAbout = () => {
    if (!about) return;
    about.destroy({ children: true });
    about = null;
  };
  scene.action('about', openAbout);
  scene.action('closeAbout', closeAbout);
  scene.region('disclaimer-modal', () =>
    about ? { x: 0, y: 0, w: 640, h: 480 } : null
  );

  const pick = (c: number) => {
    if (!engage) return;
    engage.destroy({ children: true });
    engage = null;
    audio.play([SFX.continueGame, SFX.newGame, SFX.menuBack][c]);
    if (c === 0) o.onContinue();
    if (c === 1) o.onNew();
  };
  const openEngage = () => {
    // The dialog covers the screen (without dimming it), so the menu below
    // stops reacting while it is open.
    const d = new Container();
    const block = new Graphics()
      .rect(0, 0, 640, 480)
      .fill({ color: 0, alpha: 0 });
    block.eventMode = 'static';
    d.addChild(block);
    const X = Math.trunc((640 - ENGAGE.w) / 2);
    const Y = Math.trunc((480 - ENGAGE.h) / 2);
    d.addChild(image(art, rect(0, 1744, 225, 1903), X, Y));
    ENGAGE.stripY.forEach((sy, i) => {
      const strip = image(
        art,
        rect(226, 1744 + i * 37, 368, 1780 + i * 37),
        X + ENGAGE.stripX,
        Y + sy
      );
      strip.visible = false;
      const zone = hitZone(
        X + ENGAGE.stripX,
        Y + sy,
        ENGAGE.stripW,
        ENGAGE.stripH
      );
      zone.on('pointerover', () => (strip.visible = true));
      zone.on('pointerout', () => (strip.visible = false));
      zone.on('pointertap', () => pick(i));
      d.addChild(strip, zone);
    });
    engage = d;
    v.addChild(d);
  };
  [0, 1, 2].forEach((c) => scene.action(`engage:${c}`, () => pick(c)));
  scene.region('engage', () =>
    engage ? { x: 0, y: 0, w: 640, h: 480 } : null
  );
  return scene;
}

/**
 * "Remake" under the DRACULA logo, in the menu's dark-red uncial lettering
 * with a light embossed edge, a dark one and a soft drop shadow; its right
 * end at x 345, tilted 3 degrees.
 */
function remakeTitle(): Container {
  const style = {
    fontFamily: "'Uncial', 'Antqua', serif",
    fontSize: 21,
    letterSpacing: 1,
  };
  const layer = (fill: string, dx: number, dy: number) => {
    const t = new Text({ text: 'Remake', style: { ...style, fill } });
    t.position.set(dx, dy);
    return t;
  };
  const soft = layer('#000000', 2, 2);
  soft.alpha = 0x88 / 255;
  soft.filters = [new BlurFilter({ strength: 1, quality: 2 })];
  const c = new Container();
  c.addChild(
    soft,
    layer('#2a0604', 1, 1),
    layer('#f0d0a8', -1, -1),
    layer('#6a1410', 0, 0)
  );
  const main = c.children[3] as Text;
  // Rotate about the right end of the middle of the text.
  c.pivot.set(main.width, main.height / 2);
  c.position.set(345, 127 + main.height / 2);
  c.rotation = (-3 * Math.PI) / 180;
  return c;
}

/** The small "not affiliated" note under the background's "(c) 1997 ComputerHouse GBG AB", which ends at about (617, 438). */
function disclaimerChip(onClick: () => void): Container {
  const c = new Container();
  const t = new Text({
    text: 'Fan-made remake, not affiliated with the rights holders',
    style: { fontFamily: FONT, fontSize: 9, fill: '#ffe6a0', lineHeight: 12 },
  });
  const w = Math.ceil(t.width) + 10 + 2;
  const h = 12 + 2 + 2;
  const box = new Graphics()
    .roundRect(0.5, 0.5, w - 1, h - 1, 3)
    .fill({ color: 0x000000, alpha: 0xc0 / 255 })
    .stroke({ width: 1, color: 0xc8a050 });
  t.position.set(6, 2);
  c.addChild(box, t);
  c.position.set(617 - w, 441);
  c.eventMode = 'static';
  c.cursor = 'pointer';
  c.on('pointertap', onClick);
  return c;
}

const CONTACT = 'steven@snoei.dev';

/** What this remake is and who to contact. */
function disclaimerDialog(onClose: () => void): Dialog {
  const d = new Dialog({
    stage: SCREEN,
    width: 420 + 40 + 4,
    padding: [16, 20],
    background: 0x4a3624,
    border: { width: 2, color: 0xc8a050 },
    shade: 0xaa / 255,
    shadow: true,
    onBackdrop: onClose,
  });
  const body = { fontFamily: FONT, fontSize: 13, fill: '#f4e8d0' };
  const lineHeight = Math.round(13 * 1.35);
  const paras: Span[][] = [
    [
      { text: 'This is a non-commercial, fan-made remake of the 1997 game ' },
      { text: 'Vlad Tepes Dracula', italic: true },
      { text: ', also released as ' },
      { text: 'Dracula: Reign of Terror', italic: true },
      {
        text: ', by ComputerHouse GBG AB, made to run in a web browser. It is not affiliated with or endorsed by the original developers, publishers or rights holders.',
      },
    ],
    [
      {
        text: 'I do not own the game. All original artwork, sounds, music, names and other content remain the property of their respective owners. The game is no longer sold or supported and is treated as abandonware; it is shared here only to keep it playable and for preservation.',
      },
    ],
    [
      {
        text: 'If you run into problems, or if you hold rights to this game and have a legal concern, please contact me at ',
      },
      {
        text: CONTACT,
        onClick: () => location.assign(`mailto:${CONTACT}`),
      },
      {
        text: ' and it will be dealt with promptly, including taking it down if requested.',
      },
    ],
  ];
  const heading = new Text({
    text: 'About this remake',
    style: { fontFamily: FONT, fontSize: 18, fill: '#f0d890' },
  });
  d.content.addChild(heading);
  let y = Math.ceil(heading.height) + 10;
  for (const spans of paras) {
    const p = paragraph(spans, {
      width: 420,
      style: body,
      lineHeight,
      linkColor: '#f0d890',
    });
    p.y = y;
    d.content.addChild(p);
    y += Math.ceil(p.height) + 9;
  }
  const close = new Text({
    text: 'Close',
    style: { fontFamily: FONT, fontSize: 15, fill: '#f0d890' },
  });
  close.position.set(420 - close.width, y);
  close.eventMode = 'static';
  close.cursor = 'pointer';
  close.on('pointertap', onClose);
  d.content.addChild(close);
  d.layout();
  return d;
}
