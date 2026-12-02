import { Graphics } from 'pixi.js';

import { rect } from '~/engine/assets/art-library';
import { Scene } from '~/engine/ui/scene';
import { TextField } from '~/engine/ui/text-field';

import { listSaves, readSave, writeSave } from '../campaign/save';
import type { GameState } from '../campaign/state';
import type { Art } from '../data/assets';
import { ANTQUA, CELL } from '../ui/fonts';
import { CANCEL, gameText, hitZone, image, menuButton, OK } from './kit';

/** Slot boxes: 8 at (0x15a, 0x4b + 41 * i), 214x30, the name at (0x163, 0x4f + 41 * i). */
export const SLOT = { x: 0x15a, y: 0x4b, w: 214, h: 30, pitch: 41 };
const NAME = { dx: 0x163 - 0x15a, dy: 0x4f - 0x4b };
/** Longest save name. */
const MAX_NAME = 24;
/** Two clicks on a slot within this time load or save it. */
const DOUBLE_CLICK_MS = 500;

/** The default name for a save of `game`. */
export const saveName = (game: GameState | null) =>
  game ? `Week ${game.week}, ${game.year}` : '';

/** Whether a click at `now` on `slot` completes a double click after `last`. */
export const isDoubleClick = (
  last: { slot: number; at: number } | null,
  slot: number,
  now: number
) => !!last && last.slot === slot && now - last.at <= DOUBLE_CLICK_MS;

export interface LoadSaveOptions {
  art: Art;
  mode: 'load' | 'save';
  game: GameState | null;
  onLoad: (s: GameState) => void;
  /** Leaves the panel. */
  onClose: () => void;
}

/** Load / Save panel (FUN_00420230 cases 3 and 4): MENU.ART y 0x4c4..0x6a4, 8 slots. */
export function loadSaveScene(o: LoadSaveOptions): Scene {
  const { art, mode, game } = o;
  const scene = new Scene(mode);
  const v = scene.view;
  v.addChild(image(art, rect(0, 0x4c4, 640, 0x6a4)));
  if (mode === 'save') {
    v.addChild(image(art, rect(0x1fd, 0x2a3, 0x27e, 0x2e5), 0x55, 0x35));
  }
  let saves = listSaves();
  let sel = 0;
  let name = saves[0]?.name ?? saveName(game);
  const auto = readSave('auto');

  const ok = () => {
    if (mode === 'save') {
      if (game && writeSave(String(sel), name || saveName(game), game)) {
        saves = listSaves();
        o.onClose();
      }
    } else {
      const s = sel === -1 ? auto : saves[sel];
      if (s) o.onLoad(s.state);
    }
  };

  const okButton = menuButton(art, { x: 0x5f, y: 0xab, ...OK, onClick: ok });
  const outline = new Graphics();
  const names = saves.map((s, i) => {
    const t = gameText(
      s ? s.name : '',
      SLOT.x + NAME.dx,
      SLOT.y + SLOT.pitch * i + NAME.dy
    );
    v.addChild(t);
    return t;
  });
  let field: TextField | null = null;
  const select = (i: number) => {
    sel = i;
    if (mode === 'save') name = saves[i]?.name ?? saveName(game);
    // The selected slot: a 2 px rounded outline around the box.
    outline
      .clear()
      .roundRect(
        SLOT.x - 1,
        SLOT.y + SLOT.pitch * i - 1,
        SLOT.w + 2,
        SLOT.h + 2,
        5
      )
      .stroke({ width: 2, color: 0xe8c060 });
    if (mode === 'save') {
      // The selected slot's name is edited in place.
      names.forEach((t, j) => (t.visible = j !== i));
      field?.destroy();
      field = new TextField({
        text: { font: ANTQUA, cell: CELL.normal, shadow: true },
        value: name,
        maxLength: MAX_NAME,
        onChange: (n) => (name = n),
        onSubmit: ok,
      });
      field.position.set(SLOT.x + NAME.dx, SLOT.y + SLOT.pitch * i + NAME.dy);
      v.addChild(field);
    }
    okButton.disabled = mode === 'load' ? !saves[sel] : !game;
  };
  v.addChild(outline);

  let last: { slot: number; at: number } | null = null;
  saves.forEach((_, i) => {
    const zone = hitZone(SLOT.x, SLOT.y + SLOT.pitch * i, SLOT.w, SLOT.h);
    zone.on('pointertap', () => {
      const now = performance.now();
      const double = isDoubleClick(last, i, now);
      last = double ? null : { slot: i, at: now };
      select(i);
      if (double) ok();
    });
    v.addChild(zone);
    scene.action(`slot:${i}`, () => select(i));
    scene.region(`slot-${i}`, () => ({
      x: SLOT.x,
      y: SLOT.y + SLOT.pitch * i,
      w: SLOT.w,
      h: SLOT.h,
    }));
  });
  scene.onKey((e) => !!field && field.handleKey(e));
  scene.onTick((dt) => field?.tick(dt));

  if (mode === 'load' && auto) {
    const t = gameText(`Autosave: ${auto.name}`, 0x5f, 0x150, { width: 150 });
    t.eventMode = 'static';
    t.cursor = 'pointer';
    t.on('pointertap', () => o.onLoad(auto.state));
    v.addChild(t);
    scene.action('autosave', () => o.onLoad(auto.state));
  }

  v.addChild(
    okButton,
    menuButton(art, { x: 0x5f, y: 0xf9, ...CANCEL, onClick: o.onClose })
  );
  select(0);
  scene.action('ok', () => okButton.click());
  scene.action('cancel', o.onClose);
  return scene;
}
