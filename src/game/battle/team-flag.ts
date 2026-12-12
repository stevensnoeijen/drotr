import type { SpriteDecoration } from '~/engine/render/sprite-animator';
import { rect } from '~/engine/assets/art-library';

/** Unit types that carry a flag: the catapult (6) and cannon (7). */
const FLAGGED_TYPES: ReadonlySet<number> = new Set([6, 7]);

/**
 * The team flags in BATTLE.ART, one 7x11 picture per side, side by side:
 * side 0 from x 0xa0 to 0xa7, side 1 from 0xa7 to 0xae, y 0x1018 to 0x1023
 * (FUN_00454f20 sets these four numbers after drawing a unit of type 6 or 7).
 */
const FLAG_Y = [0x1018, 0x1023] as const;
const FLAG_X = [0xa0, 0xa7, 0xae] as const;

/**
 * Where FUN_00454f20 blits the flag: 0x2f px right of and 8 px below the
 * top-left of the unit's 64 px frame (it passes sprite x + 0xcf, y + 8,
 * where the frame's x is already 0xa0 for the panel).
 */
const FLAG_DX = 0x2f;
const FLAG_DY = 8;

/**
 * The flag a siege engine carries, or undefined for any other unit. The
 * catapult and cannon share one sprite for both sides, so the flag is the
 * only sign of whose they are. Other types are drawn in team colours.
 */
export function teamFlag(unit: {
  type: number;
  side: number;
}): SpriteDecoration | undefined {
  if (!FLAGGED_TYPES.has(unit.type)) return undefined;
  const side = unit.side === 0 ? 0 : 1;
  return {
    rect: rect(FLAG_X[side], FLAG_Y[0], FLAG_X[side + 1], FLAG_Y[1]),
    dx: FLAG_DX,
    dy: FLAG_DY,
  };
}
