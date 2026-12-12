import type { SheetState, UnitSheet } from '~/engine/render/sprite-animator';
import { Anim } from '~/engine/units/entity';

import type { UnitSpriteType } from '../data/gamedata';

/**
 * The sprite sheets of the unit types a battle draws: types 0 to 7 that
 * have walk frames (`unit-sprites.json`, FUN_00454a00).
 *
 * The juggernaut's attack is a single row of 8 frames per side, the ram
 * pointing up (y 8128 for side 0, 8192 for side 1): FUN_00454f20 draws a
 * juggernaut in its attack state (+0x20 = 1) with its facing (+0x28) set to
 * 0, so that row shows whichever way it rams. The facing rows after it
 * would read the other side's frames and what lies below them.
 */
export function unitSheets(
  list: readonly UnitSpriteType[]
): Map<number, UnitSheet> {
  const oneRow = (type: number, anim: number) =>
    type === 5 && anim === Anim.Attack;
  return new Map(
    list
      .filter((t) => t.type <= 7 && t.states[0].frames)
      .map((t) => [
        t.type,
        {
          size: t.size,
          states: t.states.map((s, anim): SheetState =>
            oneRow(t.type, anim) ? { ...s, rows: 1 } : s
          ),
        },
      ])
  );
}
