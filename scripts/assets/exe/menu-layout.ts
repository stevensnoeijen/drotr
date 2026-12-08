/**
 * Where the menu screens find their pieces in MENU.ART, per language build.
 *
 * Every language edition lays MENU.ART out differently (its labels are drawn
 * into the art, in other sizes), and its DRACULA.EXE holds the coordinates
 * that go with it. The English addresses below are looked up in another
 * build through a {@link BuildMap}.
 */
import type { MenuLayout, Rect4 } from '../../../src/game/data/menu-layout';
import type { BuildMap } from './build-map';
import { readI32, sectionAt, sectionBytes, type PeImage } from './pe';
import { functionConstants, type CallSite } from './x86';

/**
 * Main menu (FUN_00420230 case 0): item x 0x46fef0, y 0x46ff10 (i32 each),
 * hover rects 0x46fd30, pressed 0x46fe10 and disabled 0x46fda0 (16 bytes
 * each). Only Load (1) and Save (2) are ever drawn disabled.
 */
const MENU_X = 0x46fef0;
const MENU_Y = 0x46ff10;
const MENU_HOVER = 0x46fd30;
const MENU_PRESSED = 0x46fe10;
const MENU_DISABLED = 0x46fda0;
const MENU_ITEMS = 7;
const MAY_BE_DISABLED = [1, 2];

/**
 * Continue / New game / Cancel dialog (FUN_00420230): its panel 0x46fe80,
 * the hover image of each choice from 0x46fe90, drawn at the x 0x46ff30 / y
 * 0x46ff40 offsets into the panel.
 */
const ENGAGE_PANEL = 0x46fe80;
const ENGAGE_STRIPS = 0x46fe90;
const ENGAGE_X = 0x46ff30;
const ENGAGE_Y = 0x46ff40;
const ENGAGE_CHOICES = 3;

/** Menu cursor (FUN_00420b30): source x and y, and its size (`mov ecx, 0x26`), as immediates. */
const CURSOR_X = 0x420b97;
const CURSOR_Y = 0x420b9f;
const CURSOR_SIZE = 0x420b68;

/**
 * The buttons' FUN_0045db60 calls: Options OK, Cancel, Default, then Load/Save
 * OK and Cancel. Arguments: x, y, normal rect, hover rect, key.
 */
const BUTTON_CALLS: readonly [number, number] = [0x41e3dd, 0x41e4f5];
const BUTTON = 0x45db60;
const BUTTON_COUNT = 5;

/**
 * FUN_00420230's FUN_00421a80 calls (dest, x0, y0, x1, y1): the Options
 * panel, the Load panel, a strip, the Save panel and the Save screen's title.
 */
const PANEL_CALLS: readonly [number, number] = [0x4203d0, 0x420580];
const COPY_RECT = 0x421a80;
/** The Options and Load panels, and the Save title, among the PANEL_CALLS copies. */
const OPTIONS_PANEL = 0;
const LOAD_PANEL = 1;
const SAVE_TITLE = 4;

/** The slider (FUN_0045e300): FUN_00421a80 copies of its knob, then the pressed knob. */
const SLIDER_CALLS: readonly [number, number] = [0x45e300, 0x45e378];

/** Thrown when a build doesn't hold the menu layout where it's expected. */
export class MenuLayoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MenuLayoutError';
  }
}

function callsTo(
  image: PeImage,
  map: BuildMap,
  range: readonly [number, number],
  target: number,
  count: number
): CallSite[] {
  const start = map.code(range[0]);
  const section = sectionAt(image, start);
  if (!section) throw new MenuLayoutError('no section holds the menu code');
  const calls = functionConstants(
    sectionBytes(image, section),
    section.va,
    start,
    map.code(range[1])
  ).calls.filter((c) => c.target === map.code(target));
  if (calls.length < count) {
    throw new MenuLayoutError(
      `expected ${count} calls to 0x${target.toString(16)}, found ${calls.length}`
    );
  }
  return calls;
}

function argRect(call: CallSite, first: number): Rect4 {
  const r = call.args.slice(first, first + 4);
  if (r.length < 4 || r.some((v) => v === undefined)) {
    throw new MenuLayoutError(
      `call at 0x${call.va.toString(16)} has no constant rect`
    );
  }
  return r as Rect4;
}

/**
 * Reads the menu layout of the build `image`; `map` takes the English
 * addresses to it (the identity for the English build).
 */
export function extractMenuLayout(image: PeImage, map: BuildMap): MenuLayout {
  const rect = (va: number): Rect4 => {
    const at = map.data(va);
    return [0, 1, 2, 3].map((k) => readI32(image, at + k * 4)) as Rect4;
  };
  const i32 = (va: number) => readI32(image, map.data(va));
  const imm32 = (va: number) => readI32(image, map.code(va));

  const items = Array.from({ length: MENU_ITEMS }, (_, i) => ({
    x: i32(MENU_X + i * 4),
    y: i32(MENU_Y + i * 4),
    hover: rect(MENU_HOVER + i * 16),
    pressed: rect(MENU_PRESSED + i * 16),
    ...(MAY_BE_DISABLED.includes(i)
      ? { disabled: rect(MENU_DISABLED + i * 16) }
      : {}),
  }));

  const strips = map.data(ENGAGE_STRIPS);
  const offsetX = map.data(ENGAGE_X);
  const offsetY = map.data(ENGAGE_Y);
  const engage = {
    panel: rect(ENGAGE_PANEL),
    choices: Array.from({ length: ENGAGE_CHOICES }, (_, i) => ({
      x: readI32(image, offsetX + i * 4),
      y: readI32(image, offsetY + i * 4),
      hover: [0, 1, 2, 3].map((k) =>
        readI32(image, strips + i * 16 + k * 4)
      ) as Rect4,
    })),
  };

  const x = imm32(CURSOR_X);
  const y = imm32(CURSOR_Y);
  const size = imm32(CURSOR_SIZE);
  const cursor: Rect4 = [x, y, x + size, y + size];

  const buttons = callsTo(image, map, BUTTON_CALLS, BUTTON, BUTTON_COUNT).map(
    (call) => ({ normal: argRect(call, 2), hover: argRect(call, 6) })
  );
  const copies = callsTo(image, map, PANEL_CALLS, COPY_RECT, SAVE_TITLE + 1);
  const slider = callsTo(image, map, SLIDER_CALLS, COPY_RECT, 2);

  return {
    items,
    engage,
    cursor,
    options: {
      panel: argRect(copies[OPTIONS_PANEL], 1),
      ok: buttons[0],
      cancel: buttons[1],
      defaults: buttons[2],
      knob: argRect(slider[0], 1),
      knobPressed: argRect(slider[1], 1),
    },
    loadSave: {
      panel: argRect(copies[LOAD_PANEL], 1),
      ok: buttons[3],
      cancel: buttons[4],
      saveTitle: argRect(copies[SAVE_TITLE], 1),
    },
  };
}
