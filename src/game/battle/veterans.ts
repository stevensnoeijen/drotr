import type { Army } from '../campaign/state';
import type { Kind } from '../data/gamedata';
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
 * The counter a veteran starts a battle with when the campaign sends it
 * along: the campaign keeps only how many veterans a county has, not their
 * counters, so each has just passed the threshold.
 */
export const CARRIED_BLOWS = VETERAN_BLOWS + 1;

/**
 * "Your soldiers can become veterans if they are good fighters" (help
 * text): whether the unit has struck more than `VETERAN_BLOWS` times. It
 * does 1.25 times the damage (`damage`) and its selection box shows a white
 * light (FUN_00454f20).
 */
export const isVeteran = (e: BattleEntity): boolean =>
  (e.blows ?? 0) > VETERAN_BLOWS;

/**
 * The veterans each side brings, handed out one by one to the units of
 * their kind as the armies deploy.
 */
export function veteranPool(veterans?: [Army, Army]) {
  const left: [Army, Army] = [{ ...veterans?.[0] }, { ...veterans?.[1] }];
  return {
    /** Whether the next unit of `kind` for `side` is a veteran (and uses one up). */
    take(side: 0 | 1, kind: Kind): boolean {
      if ((left[side][kind] ?? 0) <= 0) return false;
      left[side][kind]! -= 1;
      return true;
    },
  };
}
