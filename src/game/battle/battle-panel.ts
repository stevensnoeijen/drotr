import {
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';

import { rect, type Rect } from '~/engine/assets/art-library';
import type { FogGrid } from '~/engine/grid/fog';
import { createLongPress, type LongPress } from '~/engine/input/long-press';
import { createFogTexture } from '~/engine/render/fog-layer';

import type { ArtName } from '../data/assets';
import { t } from '../i18n';
import { CELL, drawText } from '../ui/text';
import { COMMAND_KEYS, type Command } from './orders';
import type { GroupInfo } from './selection-groups';
import type { StructureHealth, StructurePart } from './structures';

/** Size of the original side panel; the host scales it to the window height. */
export const PANEL_WIDTH = 160;
export const PANEL_HEIGHT = 480;

/** Side panel: BATTLE.ART (0,0xe60)-(0xa0,0x1040), minimap hole at (19,18)-(138,141). */
const PANEL = rect(0, 0xe60, 0xa0, 0x1040);
/** Drawn over the panel: the atlas packs other sprites into the hole. */
const MINIMAP = { x: 18, y: 18, w: 124, h: 124 };
/** Order buttons from the battle setup's FUN_0045db60 calls: screen position, normal/hover rects (40x40). */
const BUTTONS: {
  cmd: Command;
  x: number;
  y: number;
  y0: number;
  label: string;
}[] = [
  { cmd: 'walk', x: 0xf, y: 0xaa, y0: 0xe60, label: 'Walk' },
  { cmd: 'attack', x: 0x3c, y: 0xaa, y0: 0xe88, label: 'Attack' },
  { cmd: 'stop', x: 0x69, y: 0xaa, y0: 0xeb0, label: 'Stop' },
  { cmd: 'guard', x: 0xf, y: 0xd7, y0: 0xed8, label: 'Guard' },
  { cmd: 'patrol', x: 0x3c, y: 0xd7, y0: 0xf00, label: 'Patrol' },
  { cmd: 'flee', x: 0x69, y: 0xd7, y0: 0xf28, label: 'Flee' },
  { cmd: 'leave', x: 0xf, y: 0x104, y0: 0xf50, label: 'Leave' },
  {
    cmd: 'manoeuvre',
    x: 0x3c,
    y: 0x104,
    y0: 0xf78,
    label: 'Manouvre',
  },
  {
    cmd: 'coward',
    x: 0xf,
    y: 0x174,
    y0: 0xfa0,
    label: 'Coward: wimp out at first blood',
  },
  { cmd: 'normal', x: 0x3c, y: 0x174, y0: 0xfc8, label: 'Normal' },
  {
    cmd: 'berserk',
    x: 0x69,
    y: 0x174,
    y0: 0xff0,
    label: 'Berserk: no surrender, no mercy',
  },
];
const buttonRect = (y0: number, hover: boolean): Rect =>
  rect(hover ? 200 : 0xa0, y0, hover ? 0xf0 : 200, y0 + 40);
/**
 * The Council button of a visit, between the Leave row and the stance row
 * (FUN_00415550, drawn by FUN_0044fb00): BATTLE.ART normal and hover images,
 * at panel (0x27, 0x136). It has no hotkey.
 */
const COUNCIL = {
  x: 0x27,
  y: 0x136,
  normal: rect(0x166, 0xe60, 0x1b8, 0xe82),
  hover: rect(0x166, 0xe82, 0x1b8, 0xea4),
};
/**
 * The Formation walk switch (FUN_0044fb00): a gem from BATTLE.ART at panel
 * (0x1b, 0x15e), red while formation walking is on and grey while it is off,
 * and "Formation walk" (0x492294) beside it in the 15-pixel font. A click in
 * (0x1b, 0x15e)-(0x84, 0x170), the gem and its label, flips it (0x44d40e).
 */
const FORMATION = {
  x: 0x1b,
  y: 0x15e,
  on: rect(0xaf, 0x1018, 0xc1, 0x102a),
  off: rect(0xc1, 0x1018, 0xd4, 0x102a),
  label: { x: 0x32, y: 0x15e, text: 'Formation walk' },
  hit: { x1: 0x84, y1: 0x170 },
};
/**
 * The two status lines, the first and second line of the box at the bottom
 * of the panel: where the EXE writes its help for the button under the mouse
 * (FUN_00450110, (0x14, 0x1b0) and (0x14, 0x1bf)).
 */
const STATUS_LINES = [
  { x: 0x14, y: 0x1b0 },
  { x: 0x14, y: 0x1bf },
];
const STATUS_WIDTH = 122;
/**
 * The control group slots, the remake's own addition: one row of ten 15x13
 * slots (1 to 9, then 0) under the minimap and above the order
 * buttons.
 */
const GROUPS = { x: 5, y: 146, w: 15, h: 13, gapX: 0, perRow: 10 };
const GROUP_ORDER = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
/**
 * What a finger gets of the row instead: the first four slots only (1 to 4),
 * always shown and 37 panel pixels wide, which is 30 CSS pixels on a phone
 * held sideways. Five would be 24, too narrow to hit apart with a thumb. The
 * keys still have all ten.
 */
const TOUCH_GROUPS = { x: 6, w: 37, count: 4 };
/** How long a saved group shows its confirmation, in seconds. */
const SAVED_SECONDS = 1.5;
/**
 * The box a click on opens the help (DAT_00492218..24 = (15, 430)-(145, 465)); hovering it says so on the two
 * status lines (FUN_00450110).
 */
const HELP_BOX = { x: 15, y: 430, w: 130, h: 35 };
/**
 * What a finger hits, in panel pixels: each button fills its cell, up to
 * halfway to its neighbours. The order and stance buttons are 40 pixels on a
 * pitch of 45; the group slots stand edge to edge, so they only grow up to
 * the minimap and down to the first row of buttons. The Council button and
 * the Formation walk switch fill the space between the Leave and stance rows.
 */
const TOUCH = {
  button: (b: { x: number; y: number }) =>
    new Rectangle(b.x - 2.5, b.y - 2.5, 45, 45),
  slot: {
    top: MINIMAP.y + MINIMAP.h,
    bottom: 0xaa - 2.5,
  },
  council: new Rectangle(15, 302.5, 130, 43),
  formation: (withCouncil: boolean) => {
    const top = withCouncil ? 345.5 : 325;
    return new Rectangle(15, top, 130, 369.5 - top);
  },
};
/** How far (canvas pixels) a finger may move and still tap or long-press: beyond it, it drags the view on the minimap. */
const TOUCH_DRAG = 10;
/** Order buttons click with this sound. */
const ORDER_SOUND = 0x29;
const DISABLED_ALPHA = 0.45;
/** Seconds between minimap redraws (the DOM panel redrew every 200 ms). */
const MINIMAP_SECONDS = 0.2;

/** What the panel shows about the battle. */
export interface PanelStatus {
  player: number;
  enemy: number;
  selected: number;
  mode: Command | null;
  /** Whether orders walk in formation behind one leader: the gem is red. */
  formation?: boolean;
  /** The wall, tower or gate under the mouse, if any. */
  structure?: StructureHealth;
  /** The ten control groups in digit order 0..9; none shown as empty when absent. */
  groups?: readonly GroupInfo[];
}

/** How a click on a control group slot was modified. */
export interface GroupClick {
  shift: boolean;
  ctrl: boolean;
}

const PART_NAMES: Record<StructurePart, string> = {
  gate: 'Gate',
  tower: 'Tower',
  wall: 'Wall',
};

/** The battle as the minimap shows it, in fractions (0..1) of the map. */
export interface MinimapView {
  units: { x: number; y: number; side: 0 | 1 }[];
  view: { x: number; y: number; width: number; height: number };
}

export interface BattlePanelOptions {
  /** A texture for a rectangle of an art sheet. */
  texture: (sheet: ArtName, r: Rect) => Texture;
  /** The county's own minimap in COUNCIL.ART. */
  minimapRect: Rect;
  fog: FogGrid;
  /** False where there is nowhere to retreat to: Leave is locked. */
  canLeave: boolean;
  onCommand: (c: Command) => void;
  /** A click on the Formation walk switch: flip it. */
  onFormation: () => void;
  /** A click on the status box, which the original makes the way to the help screen (0x44ba30). */
  onHelp?: () => void;
  /**
   * Visiting a county of ours: shows the Council button, which goes back to
   * the council (0x44c0b4). Without it, in a battle, the button is not there.
   */
  onCouncil?: () => void;
  /** A click on control group slot `n` (0..9): select, add (Shift) or save (Ctrl). */
  onGroup?: (n: number, click: GroupClick) => void;
  /** A click on the minimap, as fractions of the map. */
  onMinimap: (fx: number, fy: number) => void;
  /** A right click on the minimap, as fractions of the map: an order there. */
  onMinimapOrder: (fx: number, fy: number) => void;
  /** A finger's tap on the minimap, which has no right click to tell an order by. */
  onMinimapTap: (fx: number, fy: number) => void;
  /** A finger dragged over the minimap: the view goes along. */
  onMinimapDrag: (fx: number, fy: number) => void;
  play: (sound: number) => void;
}

/**
 * The battle's side panel, drawn in Pixi at the original 160x480 size:
 * minimap, order and stance buttons with their hover images and two status
 * lines, the first of which also shows the health of a wall, tower or gate
 * under the mouse. The Council button shows only while visiting a county of
 * ours with no battle (`onCouncil`, 0x44fb81). It owns everything it creates and
 * knows nothing about where it is shown, so any Pixi layer can host it.
 */
export interface BattlePanel {
  readonly view: Container;
  /** Refreshes the status lines, the active mode and (a few times a second) the minimap. */
  update(status: PanelStatus, minimap: () => MinimapView, dt: number): void;
  /** The text on the status lines. */
  text(): string[];
  /** Whether a finger is the pointer now: its hit areas are bigger than the mouse's. */
  setTouch(on: boolean): void;
  /** Canvas pixels per original pixel the text is drawn at: panel scale times the renderer's resolution. */
  setTextResolution(resolution: number): void;
  destroy(): void;
}

/**
 * A text line as the EXE places it (see `drawText`), on a canvas texture drawn
 * smooth at `resolution` canvas pixels per original pixel and shown at its
 * original size, so it stays sharp when the panel is scaled up.
 */
function textLine(
  width: number,
  cell: number,
  align: CanvasTextAlign = 'left',
  resolution = 1
) {
  const sprite = new Sprite();
  let texture: Texture | null = null;
  let shown: string | null = null;
  let res = resolution;
  const draw = () => {
    texture?.destroy(true);
    texture = null;
    sprite.scale.set(1 / res);
    if (shown === null) return;
    const canvas = document.createElement('canvas');
    drawText(canvas, [shown], cell, '#ffffff', true, width, align, res);
    texture = Texture.from(canvas, true);
    sprite.texture = texture;
  };
  return {
    sprite,
    set(text: string) {
      if (text === shown) return;
      shown = text;
      draw();
    },
    setResolution(r: number) {
      if (r === res) return;
      res = r;
      draw();
    },
    get text() {
      return shown;
    },
    destroy() {
      sprite.destroy();
      texture?.destroy(true);
    },
  };
}

export function createBattlePanel(opts: BattlePanelOptions): BattlePanel {
  const view = new Container();
  view.label = 'battle-panel';
  // Black under the art, so the map never shows through.
  view.addChild(
    new Graphics().rect(0, 0, PANEL_WIDTH, PANEL_HEIGHT).fill(0x000000)
  );
  view.addChild(new Sprite(opts.texture('battle', PANEL)));

  /** The panel's text lines, redrawn when the resolution they are drawn at changes. */
  const textLines: ReturnType<typeof textLine>[] = [];
  let textResolution = 1;
  const line = (
    width: number,
    cell: number,
    align: CanvasTextAlign = 'left'
  ) => {
    const l = textLine(width, cell, align, textResolution);
    textLines.push(l);
    return l;
  };

  /** Every control with its hit area for the mouse (null: what is drawn) and for a finger. */
  const hitAreas: {
    of: Container;
    mouse: Rectangle | null;
    touch: Rectangle;
  }[] = [];

  // --- Minimap: the county's minimap, the shadow of war, units and the view.
  const minimap = new Container();
  minimap.label = 'minimap';
  minimap.position.set(MINIMAP.x, MINIMAP.y);
  minimap.addChild(
    new Graphics().rect(0, 0, MINIMAP.w, MINIMAP.h).fill(0x000000)
  );
  const land = new Sprite(opts.texture('council', opts.minimapRect));
  land.setSize(MINIMAP.w, MINIMAP.h);
  // The EXE draws a pixel per tile in MiniMap.wg[tile * 3 + fog] (FUN_0044fc40):
  // black where unexplored, about half as bright on known land. The remake
  // darkens the county's minimap with black at those strengths.
  const fog = createFogTexture(opts.fog);
  const fogSprite = new Sprite(fog.texture);
  fogSprite.setSize(MINIMAP.w, MINIMAP.h);
  const marks = new Graphics();
  minimap.addChild(land, fogSprite, marks);
  minimap.eventMode = 'static';
  minimap.cursor = 'inherit';
  const minimapAt = (e: FederatedPointerEvent): [number, number] => {
    const p = e.getLocalPosition(minimap);
    return [
      Math.min(1, Math.max(0, p.x / MINIMAP.w)),
      Math.min(1, Math.max(0, p.y / MINIMAP.h)),
    ];
  };
  /** The last finger that went down on the minimap, and whether it drags. */
  let finger: { id: number; x: number; y: number; drags: boolean } | null =
    null;
  minimap.on('pointerdown', (e: FederatedPointerEvent) => {
    if (e.pointerType !== 'touch') return;
    finger = { id: e.pointerId, x: e.global.x, y: e.global.y, drags: false };
  });
  minimap.on('globalpointermove', (e: FederatedPointerEvent) => {
    if (finger?.id !== e.pointerId) return;
    finger.drags ||=
      Math.hypot(e.global.x - finger.x, e.global.y - finger.y) > TOUCH_DRAG;
    if (finger.drags) opts.onMinimapDrag(...minimapAt(e));
  });
  minimap.on('pointerupoutside', (e: FederatedPointerEvent) => {
    if (finger?.id === e.pointerId) finger = null;
  });
  minimap.on('pointertap', (e: FederatedPointerEvent) => {
    if (e.pointerType === 'touch') {
      const tapped = finger?.id === e.pointerId && !finger.drags;
      finger = null;
      if (tapped) opts.onMinimapTap(...minimapAt(e));
    } else if (e.button === 2) opts.onMinimapOrder(...minimapAt(e));
    else opts.onMinimap(...minimapAt(e));
  });
  minimap.on('rightclick', (e: FederatedPointerEvent) => e.preventDefault());
  minimap.on('contextmenu', (e: Event) => e.preventDefault());
  view.addChild(minimap);
  let sinceMinimap = Infinity;
  const drawMinimap = (m: MinimapView) => {
    fog.update();
    marks.clear();
    for (const u of m.units) {
      marks
        .rect(u.x * MINIMAP.w - 1, u.y * MINIMAP.h - 1, 2, 2)
        .fill(u.side ? 0xff3030 : 0x40a0ff);
    }
    marks
      .rect(
        m.view.x * MINIMAP.w,
        m.view.y * MINIMAP.h,
        m.view.width * MINIMAP.w,
        m.view.height * MINIMAP.h
      )
      .stroke({ color: 0xffffff, width: 1 });
  };

  /** The long presses being waited for, one per control. */
  const longPresses: LongPress[] = [];
  /**
   * A control with help on the status lines: the mouse shows it by being over
   * the control, a finger by staying down on it, which then is no tap.
   */
  const bindControl = (
    target: Container,
    on: {
      /** The pointer is on the control: a finger as soon as it touches. */
      over?: (over: boolean) => void;
      help: (shown: boolean) => void;
      /** A finger's long press, in place of showing the help. */
      hold?: () => void;
      tap: (e: FederatedPointerEvent) => void;
    }
  ) => {
    const longPress = createLongPress({ distance: TOUCH_DRAG });
    longPresses.push(longPress);
    const isTouch = (e: FederatedPointerEvent) => e.pointerType === 'touch';
    const leave = () => {
      longPress.stopWaiting();
      on.over?.(false);
      on.help(false);
    };
    target.on('pointerover', (e: FederatedPointerEvent) => {
      on.over?.(true);
      if (!isTouch(e)) on.help(true);
    });
    target.on('pointerout', leave);
    target.on('pointerdown', (e: FederatedPointerEvent) => {
      if (isTouch(e))
        longPress.press(e.pointerId, e.global, () =>
          on.hold ? on.hold() : on.help(true)
        );
    });
    target.on('globalpointermove', (e: FederatedPointerEvent) =>
      longPress.move(e.pointerId, e.global)
    );
    // Pixi does not always send a lifted finger's `pointerout`.
    target.on('pointerup', (e: FederatedPointerEvent) => {
      if (isTouch(e)) leave();
    });
    target.on('pointerupoutside', (e: FederatedPointerEvent) => {
      if (!isTouch(e)) return;
      leave();
      longPress.release(e.pointerId);
    });
    target.on('pointertap', (e: FederatedPointerEvent) => {
      if (!longPress.release(e.pointerId)) on.tap(e);
    });
  };

  // --- Buttons, with the tip shown in the status line while hovered.
  let tip = '';
  const button = (o: {
    x: number;
    y: number;
    normal: () => Rect;
    hover: Rect;
    disabled: boolean;
    sound: number;
    tip: string;
    action: () => void;
    label: string;
    touch: Rectangle;
  }) => {
    const s = new Sprite(opts.texture('battle', o.normal()));
    s.label = o.label;
    s.position.set(o.x, o.y);
    s.alpha = o.disabled ? DISABLED_ALPHA : 1;
    s.eventMode = 'static';
    s.cursor = 'inherit';
    // A hit area is in the button's own coordinates.
    const { x, y, width, height } = o.touch;
    const touch = new Rectangle(x - o.x, y - o.y, width, height);
    hitAreas.push({ of: s, mouse: null, touch });
    let over = false;
    const refresh = () => {
      s.texture = opts.texture(
        'battle',
        over && !o.disabled ? o.hover : o.normal()
      );
    };
    bindControl(s, {
      over(now) {
        over = now;
        refresh();
      },
      help(shown) {
        tip = shown ? o.tip : '';
      },
      tap() {
        if (o.disabled) return;
        opts.play(o.sound);
        o.action();
      },
    });
    view.addChild(s);
    return refresh;
  };
  let mode: Command | null = null;
  const refreshers = BUTTONS.map((b) =>
    button({
      x: b.x,
      y: b.y,
      normal: () => buttonRect(b.y0, mode === b.cmd),
      hover: buttonRect(b.y0, true),
      disabled: b.cmd === 'leave' && !opts.canLeave,
      sound: ORDER_SOUND,
      tip: `${b.label} - ${COMMAND_KEYS[b.cmd]}`,
      action: () => opts.onCommand(b.cmd),
      label: `cmd-${b.cmd}`,
      touch: TOUCH.button(b),
    })
  );

  if (opts.onCouncil) {
    const onCouncil = opts.onCouncil;
    button({
      x: COUNCIL.x,
      y: COUNCIL.y,
      normal: () => COUNCIL.normal,
      hover: COUNCIL.hover,
      disabled: false,
      sound: ORDER_SOUND,
      tip: 'Council',
      action: onCouncil,
      label: 'cmd-council',
      touch: TOUCH.council,
    });
  }

  // --- Control groups: one row of ten slots, shown only while a group holds troops, the saved groups.
  /** A finger is the pointer: the row is four wide slots, always shown. */
  let fingers = false;
  let selectedNow = 0;
  /** The confirmation of a group a finger saved, and how long it still shows. */
  let saved = '';
  let savedFor = 0;
  const slots = GROUP_ORDER.map((n, i) => {
    const slot = new Container();
    slot.label = `group-${n}`;
    const bg = new Graphics();
    const num = line(TOUCH_GROUPS.w, CELL.small, 'center');
    num.set(String(n));
    slot.addChild(bg, num.sprite);
    slot.eventMode = 'static';
    slot.cursor = 'inherit';
    hitAreas.push({
      of: slot,
      mouse: null,
      touch: new Rectangle(
        0,
        TOUCH.slot.top - GROUPS.y,
        TOUCH_GROUPS.w,
        TOUCH.slot.bottom - TOUCH.slot.top
      ),
    });
    let info: GroupInfo = { count: 0, active: false };
    let flash = 0;
    /** Where and how wide the slot stands, for the mouse's row or a finger's. */
    const place = () => {
      const w = fingers ? TOUCH_GROUPS.w : GROUPS.w;
      slot.position.set(
        (fingers ? TOUCH_GROUPS.x : GROUPS.x) + i * w,
        GROUPS.y
      );
      num.sprite.x = (w - TOUCH_GROUPS.w) / 2;
      bg.clear()
        .rect(0, 0, w, GROUPS.h - 1)
        .fill({ color: flash > 0 ? 0x806000 : 0x000000, alpha: 0.6 })
        .stroke({
          color: flash > 0 || info.active ? 0xffd040 : 0x606060,
          width: 1,
        });
      slot.alpha = info.count ? 1 : 0.45;
    };
    const draw = place;
    draw();
    const tipText = () =>
      `Group ${n}: ${info.count ? `${info.count} men` : 'empty'} - ${n}`;
    let help = false;
    bindControl(slot, {
      help(shown) {
        help = shown;
      },
      // A finger saves with a long press; nothing selected, nothing to save.
      hold() {
        if (!selectedNow) return;
        opts.onGroup?.(n, { shift: false, ctrl: true });
        saved = `Group ${n} saved: ${selectedNow} men`;
        savedFor = SAVED_SECONDS;
        flash = SAVED_SECONDS;
        draw();
      },
      tap(e) {
        if (!e.ctrlKey && !info.count) return;
        opts.onGroup?.(n, { shift: !!e.shiftKey, ctrl: !!e.ctrlKey });
      },
    });
    view.addChild(slot);
    return {
      set(next: GroupInfo) {
        if (next.count === info.count && next.active === info.active) return;
        info = next;
        draw();
      },
      /** Counts the confirmation down. */
      tick(dt: number) {
        if (flash <= 0) return;
        flash -= dt;
        draw();
      },
      /** The row for a mouse or for a finger. */
      relayout: draw,
      /** The status line text while this slot shows its help. */
      tip: () => (help ? tipText() : ''),
      /** Hidden slots take no clicks or hover. */
      show(on: boolean) {
        if (slot.visible === on) return;
        slot.visible = on;
        slot.eventMode = on ? 'static' : 'none';
        if (!on) help = false;
      },
      destroy: () => num.destroy(),
    };
  });
  // --- Formation walk: the gem shows the setting, a click flips it.
  let formation = false;
  const gem = new Sprite(opts.texture('battle', FORMATION.off));
  gem.label = 'formation-gem';
  gem.position.set(FORMATION.x, FORMATION.y);
  const formationLabel = line(PANEL_WIDTH - FORMATION.label.x, CELL.normal);
  formationLabel.set(FORMATION.label.text);
  formationLabel.sprite.position.set(FORMATION.label.x, FORMATION.label.y);
  const formationSwitch = new Container();
  formationSwitch.label = 'formation';
  formationSwitch.addChild(gem, formationLabel.sprite);
  formationSwitch.eventMode = 'static';
  formationSwitch.cursor = 'inherit';
  formationSwitch.interactiveChildren = false;
  const formationHit = new Rectangle(
    FORMATION.x,
    FORMATION.y,
    FORMATION.hit.x1 - FORMATION.x,
    FORMATION.hit.y1 - FORMATION.y
  );
  formationSwitch.hitArea = formationHit;
  hitAreas.push({
    of: formationSwitch,
    mouse: formationHit,
    touch: TOUCH.formation(!!opts.onCouncil),
  });
  formationSwitch.on('pointertap', (e: FederatedPointerEvent) => {
    if (e.button === 0) opts.onFormation();
  });
  view.addChild(formationSwitch);

  // --- The status box: a click opens the help, except while the Patrol click mode waits for its target.
  let overHelp = false;
  const helpBox = new Container();
  helpBox.label = 'help-box';
  helpBox.eventMode = 'static';
  helpBox.cursor = 'inherit';
  helpBox.hitArea = new Rectangle(
    HELP_BOX.x,
    HELP_BOX.y,
    HELP_BOX.w,
    HELP_BOX.h
  );
  bindControl(helpBox, {
    help(shown) {
      overHelp = shown;
    },
    tap(e) {
      if (e.button === 0 && mode !== 'patrol') opts.onHelp?.();
    },
  });
  view.addChild(helpBox);

  const lines = STATUS_LINES.map((l, i) => {
    const t = line(STATUS_WIDTH, CELL.small);
    t.sprite.label = `status-${i}`;
    t.sprite.position.set(l.x, l.y);
    view.addChild(t.sprite);
    return t;
  });

  return {
    view,
    update(status, minimapView, dt) {
      if (status.mode !== mode) {
        mode = status.mode;
        refreshers.forEach((r) => r());
      }
      if (!!status.formation !== formation) {
        formation = !!status.formation;
        gem.texture = opts.texture(
          'battle',
          formation ? FORMATION.on : FORMATION.off
        );
      }
      // A button's tip, else the health of the part of a castle under the
      // mouse, else the armies. The EXE shows no health of a castle's parts.
      const { structure } = status;
      // The slots only show while some group holds troops.
      const anyGroup = !!status.groups?.some((g) => g.count > 0);
      selectedNow = status.selected;
      if (savedFor > 0) savedFor -= dt;
      slots.forEach((g, i) => {
        g.tick(dt);
        g.show(fingers ? i < TOUCH_GROUPS.count : anyGroup);
        g.set(status.groups?.[GROUP_ORDER[i]] ?? { count: 0, active: false });
      });
      lines[0].set(
        (savedFor > 0 ? saved : '') ||
          tip ||
          slots.map((g) => g.tip()).find(Boolean) ||
          (overHelp
            ? t('battle.quickHelp')
            : structure
              ? `${PART_NAMES[structure.part]} ${structure.percent}%`
              : `Ours ${status.player}  Foes ${status.enemy}`)
      );
      lines[1].set(
        overHelp
          ? t('battle.helpScreen')
          : status.selected
            ? `${status.selected} selected`
            : 'Esc: menu'
      );
      sinceMinimap += dt;
      if (sinceMinimap >= MINIMAP_SECONDS) {
        sinceMinimap = 0;
        drawMinimap(minimapView());
      }
    },
    text: () => lines.map((l) => l.text ?? ''),
    setTouch(on) {
      for (const a of hitAreas) a.of.hitArea = on ? a.touch : a.mouse;
      if (on === fingers) return;
      fingers = on;
      for (const g of slots) g.relayout();
    },
    setTextResolution(resolution) {
      textResolution = resolution;
      for (const l of textLines) l.setResolution(resolution);
    },
    destroy() {
      for (const p of longPresses) p.cancel();
      for (const l of lines) l.destroy();
      for (const g of slots) g.destroy();
      formationLabel.destroy();
      fog.destroy();
      view.destroy({ children: true });
    },
  };
}
