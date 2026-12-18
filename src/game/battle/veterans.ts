import type { BattleEntity } from './entity';

/**
 * Blows and shots after which a unit is a veteran: its counter (unit+8) must
 * be above this (`cmp [unit+8], 0xf` in FUN_00455c10 at 0x455f3d and
 * FUN_00459ee0).
 */
export const VETERAN_BLOWS = 15;
/** What a veteran's damage roll is multiplied by: the double at 0x469240 (FUN_00455c10 at 0x455f46, FUN_00459ee0 at 0x45a105). */
export const VETERAN_FACTOR = 1.25;
/**
 * "Your soldiers can become veterans if they are good fighters" (help
 * text): whether the unit has struck more than `VETERAN_BLOWS` times. It
 * does 1.25 times the damage (`damage`) and its selection box shows a white
 * light (FUN_00454f20).
 */
export const isVeteran = (e: BattleEntity): boolean =>
  (e.blows ?? 0) > VETERAN_BLOWS;
