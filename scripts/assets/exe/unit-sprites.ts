/**
 * Unit sprite layout in BATTLE.ART, from the literal initialiser FUN_00454a00
 * (drawn by FUN_00454f20). For unit type T, state S (0 walk, 1 attack, 2 die)
 * and side 0..2, with k = (3T + S) * 3 + side:
 *
 * - frame size `[0x7a1380 + 4T]` (square, px) and anchor offset `[0x7a0f60 + 4T]`;
 * - frame count `[0x7a13b0 + 4(3T + S)]`;
 * - frame grid origin x `[0x7a0fa0 + 4k]`, y `[0x7a1150 + 4k]`; frame f of
 *   direction d starts at (x + size * f, y + size * d).
 *
 * The size table holds 12 types (it ends where the frame-count table starts),
 * and types without a size (2 and 8) have no sprites. Tables the initialiser
 * leaves alone are zero, like the EXE's zero-filled data.
 */
import type { UnitSpriteType } from '../../../src/game/data/gamedata';
import { FUNCTIONS, type DraculaExe } from './dracula-exe';

const SIZE = 0x7a1380;
const OFFSET = 0x7a0f60;
const FRAMES = 0x7a13b0;
const BASE_X = 0x7a0fa0;
const BASE_Y = 0x7a1150;
/** (FRAMES - SIZE) / 4 */
const TYPES = 12;
const STATES = 3;
const SIDES = 3;

export function extractUnitSprites(exe: DraculaExe): UnitSpriteType[] {
  const lit = exe.literals(FUNCTIONS.unitSprites);
  const at = (va: number) => lit.get(va) ?? 0;
  const types: UnitSpriteType[] = [];
  for (let type = 0; type < TYPES; type++) {
    const size = at(SIZE + type * 4);
    if (!size) continue;
    types.push({
      type,
      size,
      offset: at(OFFSET + type * 4),
      states: Array.from({ length: STATES }, (_, s) => ({
        frames: at(FRAMES + (3 * type + s) * 4),
        base: Array.from({ length: SIDES }, (_, side): [number, number] => {
          const k = (3 * type + s) * 3 + side;
          return [at(BASE_X + k * 4), at(BASE_Y + k * 4)];
        }),
      })),
    });
  }
  return types;
}
