import {
  Container,
  Graphics,
  Sprite,
  Texture,
  type FederatedPointerEvent,
} from 'pixi.js';

import { rect, type Rect } from '~/engine/assets/art-library';
import type { FogGrid } from '~/engine/grid/fog';
import { createFogTexture } from '~/engine/render/fog-layer';

import type { ArtName } from '../data/assets';
import { CELL, drawText } from '../ui/text';
import { COMMAND_KEYS, type Command } from './orders';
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
    label: 'Manouvre (not reconstructed)',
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
 * The two status lines, the first and second line of the box at the bottom
 * of the panel: where the EXE writes its help for the button under the mouse
 * (FUN_00450110, (0x14, 0x1b0) and (0x14, 0x1bf)).
 */
const STATUS_LINES = [
  { x: 0x14, y: 0x1b0 },
  { x: 0x14, y: 0x1bf },
];
const STATUS_WIDTH = 122;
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
  /** The wall, tower or gate under the mouse, if any. */
  structure?: StructureHealth;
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
  /**
   * Visiting a county of ours: shows the Council button, which goes back to
   * the council (0x44c0b4). Without it, in a battle, the button is not there.
   */
  onCouncil?: () => void;
  /** A click on the minimap, as fractions of the map. */
  onMinimap: (fx: number, fy: number) => void;
  /** A right click on the minimap, as fractions of the map: an order there. */
  onMinimapOrder: (fx: number, fy: number) => void;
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
  destroy(): void;
}

/** A text line as the EXE draws it (see `drawText`), on a canvas texture. */
function textLine(width: number, cell: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = cell + 1;
  const texture = Texture.from(canvas, true);
  texture.source.scaleMode = 'nearest';
  const sprite = new Sprite(texture);
  let shown: string | null = null;
  return {
    sprite,
    set(text: string) {
      if (text === shown) return;
      shown = text;
      drawText(canvas, [text], cell, '#ffffff', true, width, 'left');
      texture.source.update();
    },
    get text() {
      return shown;
    },
    destroy() {
      sprite.destroy();
      texture.destroy(true);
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
  minimap.on('pointertap', (e: FederatedPointerEvent) => {
    const p = e.getLocalPosition(minimap);
    const fx = Math.min(1, Math.max(0, p.x / MINIMAP.w));
    const fy = Math.min(1, Math.max(0, p.y / MINIMAP.h));
    if (e.button === 2) opts.onMinimapOrder(fx, fy);
    else opts.onMinimap(fx, fy);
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
  }) => {
    const s = new Sprite(opts.texture('battle', o.normal()));
    s.label = o.label;
    s.position.set(o.x, o.y);
    s.alpha = o.disabled ? DISABLED_ALPHA : 1;
    s.eventMode = 'static';
    s.cursor = 'inherit';
    let over = false;
    const refresh = () => {
      s.texture = opts.texture(
        'battle',
        over && !o.disabled ? o.hover : o.normal()
      );
    };
    s.on('pointerover', () => {
      over = true;
      tip = o.tip;
      refresh();
    });
    s.on('pointerout', () => {
      over = false;
      tip = '';
      refresh();
    });
    s.on('pointertap', () => {
      if (o.disabled) return;
      opts.play(o.sound);
      o.action();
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
      disabled: b.cmd === 'manoeuvre' || (b.cmd === 'leave' && !opts.canLeave),
      sound: ORDER_SOUND,
      tip: `${b.label} - ${COMMAND_KEYS[b.cmd]}`,
      action: () => opts.onCommand(b.cmd),
      label: `cmd-${b.cmd}`,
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
    });
  }

  const lines = STATUS_LINES.map((l, i) => {
    const t = textLine(STATUS_WIDTH, CELL.small);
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
      // A button's tip, else the health of the part of a castle under the
      // mouse, else the armies. The EXE shows no health of a castle's parts.
      const { structure } = status;
      lines[0].set(
        tip ||
          (structure
            ? `${PART_NAMES[structure.part]} ${structure.percent}%`
            : `Ours ${status.player}  Foes ${status.enemy}`)
      );
      lines[1].set(
        status.selected ? `${status.selected} selected` : 'Esc: menu'
      );
      sinceMinimap += dt;
      if (sinceMinimap >= MINIMAP_SECONDS) {
        sinceMinimap = 0;
        drawMinimap(minimapView());
      }
    },
    text: () => lines.map((l) => l.text ?? ''),
    destroy() {
      for (const l of lines) l.destroy();
      fog.destroy();
      view.destroy({ children: true });
    },
  };
}
