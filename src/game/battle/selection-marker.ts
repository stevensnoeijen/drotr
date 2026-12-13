import type { Point } from '~/engine/grid/pathfinding';
import type { SelectionBox, ViewRect } from '~/engine/render/overlays';
import type { Stance } from '~/engine/units/entity';

/** Colours of FUN_0041d150. */
export const GREEN = 0x00ff00;
export const YELLOW = 0xffff00;
export const RED = 0xff0000;
export const BLUE = 0x4040ff;
export const WHITE = 0xffffff;

/**
 * The battle view in 640x480 screen pixels that FUN_00454f20 clips the
 * marker to: right of the 160 px side panel.
 */
export const EXE_VIEW: ViewRect = {
  left: 0xa0,
  top: 0,
  right: 0x27f,
  bottom: 0x1df,
};

/** FUN_00454f20 never fills more than 40 px of the bar. */
const MAX_FILL = 40;

/**
 * Health bar colour (FUN_00454f20): green at half health or more, yellow
 * from a quarter, red below that.
 */
export function healthColor(share: number): number {
  if (share < 0.25) return RED;
  if (share < 0.5) return YELLOW;
  return GREEN;
}

/** State-of-mind light (unit+0x14): 0 coward yellow, 1 normal blue, 2 berserk red. */
export function mindColor(mind: Stance): number {
  return mind === 'coward' ? YELLOW : mind === 'berserk' ? RED : BLUE;
}

export interface MarkedUnit {
  /** Where the sprite is centred, in world pixels. */
  centre: Point;
  /** Sprite frame size (0x7a1380) and inset (0x7a0f60), in pixels. */
  size: number;
  inset: number;
  /** Health share, 0..1. */
  health: number;
  mind: Stance;
  veteran: boolean;
}

/**
 * The selection marker of FUN_00454f20 (English DRACULA.EXE): a box set
 * `inset` pixels inside the sprite's square, which for every type is the
 * unit's cells (20 px for a 32 px sprite with inset 6, 40 px for a 64 px one
 * with inset 12). The bar's fill is `__ftol((size - 2 * inset - 2) * hp /
 * max hp) + 1` pixels, so a full bar fills the whole row between the box's
 * sides; the EXE caps it at 40.
 */
export function selectionMarker(u: MarkedUnit): SelectionBox {
  const x0 = Math.round(u.centre.x - u.size / 2) + u.inset;
  const y0 = Math.round(u.centre.y - u.size / 2) + u.inset;
  const side = u.size - 2 * u.inset;
  const share = Math.max(0, u.health);
  return {
    x0,
    y0,
    x1: x0 + side,
    y1: y0 + side,
    fill: Math.min(MAX_FILL, Math.trunc((side - 2) * share) + 1),
    fillColor: healthColor(share),
    lights: {
      left: mindColor(u.mind),
      // The EXE lights it after more than 15 blows or shots (unit+8 > 15);
      // the remake's veterans are decided otherwise.
      right: u.veteran ? WHITE : undefined,
    },
  };
}
