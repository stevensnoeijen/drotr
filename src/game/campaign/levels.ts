import {
  KINDS,
  type GameData,
  type Kind,
  type UnitTable,
} from '../data/gamedata';
import type { GameState } from './state';

/**
 * Armament and architecture levels (Administration tab): armament is DAT_0046b7d8 (1..5), architecture DAT_0046b7dc
 * (1..4). A new game starts both at 1 (FUN_00416e10); the cheats STRONGERSTEEL and BETTERBRICKS raise them by one up
 * to those limits. Raising a level costs gold only, paid up front (FUN_004335f5), and takes some weeks; one upgrade
 * per track runs at a time.
 */
export type Track = 'armament' | 'architecture';
export const TRACKS: Track[] = ['armament', 'architecture'];
export const MAX_LEVEL: Record<Track, number> = {
  armament: 5,
  architecture: 4,
};

/**
 * Gold and weeks to raise a level, indexed by the current level (index 0 is never used): armament gold 0x48eaa0 and
 * weeks 0x48eab8, architecture gold 0x48ead0 and weeks 0x48eae0.
 */
export const UPGRADE_GOLD: Record<Track, number[]> = {
  armament: [100, 150, 200, 250, 300],
  architecture: [150, 200, 250, 300],
};
export const UPGRADE_WEEKS: Record<Track, number[]> = {
  armament: [5, 7, 9, 11, 13],
  architecture: [6, 8, 10, 13],
};

export const level = (s: GameState, t: Track) => s[t];
/** Week counter of a running upgrade (DAT_006f0fc0 / DAT_006f0fc4): 1 once paid, one more at each week's end. */
export const upgrading = (s: GameState, t: Track) => s.upgrading?.[t] ?? 0;
export const upgradeGold = (s: GameState, t: Track) =>
  UPGRADE_GOLD[t][level(s, t)];
export const upgradeWeeks = (s: GameState, t: Track) =>
  UPGRADE_WEEKS[t][level(s, t)];

/** The Upgrade button works when the level can still go up, nothing is running on that track and the gold is there. */
export const canUpgrade = (s: GameState, t: Track) =>
  level(s, t) < MAX_LEVEL[t] &&
  !upgrading(s, t) &&
  s.res.gold >= upgradeGold(s, t);
/** Only in the week it was paid can an upgrade be called off ("In progress / Click to cancel" while the counter is 1). */
export const canCancelUpgrade = (s: GameState, t: Track) =>
  upgrading(s, t) === 1;

/**
 * Click on Upgrade (FUN_004335f5): pay and start, or call off with a full refund in the week it was paid. Anything
 * else leaves the state as it is.
 */
export function toggleUpgrade(s: GameState, t: Track): GameState {
  const gold = upgradeGold(s, t);
  if (canCancelUpgrade(s, t))
    return {
      ...s,
      res: { ...s.res, gold: s.res.gold + gold },
      upgrading: { ...s.upgrading, [t]: 0 },
    };
  if (!canUpgrade(s, t)) return s;
  return {
    ...s,
    res: { ...s.res, gold: s.res.gold - gold },
    upgrading: { ...s.upgrading, [t]: 1 },
  };
}

/**
 * End of week (start of FUN_0043ebfb): each running upgrade counts a week, and once its counter passes the weeks for
 * the current level the level goes up by one and the counter is cleared. So an upgrade takes as many week ends as
 * the table says.
 */
export function advanceUpgrades(s: GameState): {
  armament: number;
  architecture: number;
  upgrading: { armament: number; architecture: number };
  raised: Track[];
} {
  const out = {
    armament: s.armament,
    architecture: s.architecture,
    upgrading: {
      armament: upgrading(s, 'armament'),
      architecture: upgrading(s, 'architecture'),
    },
    raised: [] as Track[],
  };
  for (const t of TRACKS) {
    const n = out.upgrading[t];
    if (!n) continue;
    if (n + 1 > UPGRADE_WEEKS[t][out[t]]) {
      out[t] += 1;
      out.upgrading[t] = 0;
      out.raised.push(t);
    } else out.upgrading[t] = n + 1;
  }
  return out;
}

/** A saved game from before the levels were in: architecture 1, armament within 1..5, nothing running. */
export function withLevels(s: GameState): GameState {
  const clamp = (v: unknown, max: number) =>
    typeof v === 'number' && v >= 1 ? Math.min(Math.floor(v), max) : 1;
  return {
    ...s,
    armament: clamp(s.armament, MAX_LEVEL.armament),
    architecture: clamp(s.architecture, MAX_LEVEL.architecture),
  };
}

/**
 * Armament level a unit needs before it can be trained: the fall-through switch on DAT_0046b7d8 in the training click
 * FUN_00434c73, the panel FUN_00435c96 and its help FUN_004393fe. Swordsmen and crossbowmen always, the juggernaut
 * from 1, knights and spies from 2, the catapult from 3 and the cannon from 4; level 5 adds no unit.
 */
export const ARMAMENT_NEEDED: Record<Kind, number> = {
  0: 1,
  1: 1,
  3: 2,
  5: 1,
  6: 3,
  7: 4,
  8: 2,
};
/**
 * Armament level from which a unit uses the upgraded column of the unit tables. Completing an armament upgrade sets
 * the per-type index 0x7a1448[type] to 1 (FUN_0043ebfb, keyed on the old level): 1->2 the juggernaut, 2->3 swordsmen,
 * crossbowmen and knights, 3->4 the catapult, 4->5 the cannon and spies. "Each unit is automatically raised one step
 * when the armament reaches the right level" (manual).
 */
export const UPGRADED_AT: Record<Kind, number> = {
  0: 3,
  1: 3,
  3: 3,
  5: 2,
  6: 4,
  7: 5,
  8: 5,
};
export const unitColumn = (armament: number, k: Kind): 0 | 1 =>
  armament >= UPGRADED_AT[k] ? 1 : 0;
/** The unit types on their upgraded column at this armament level. */
export const upgradedKinds = (armament: number): Kind[] =>
  KINDS.filter((k) => unitColumn(armament, k) === 1);
/**
 * One unit stat at the given armament level. The index is global per unit type, so it is the same for every side:
 * training costs and time (FUN_00433192, FUN_0043ebfb), upkeep and the panel (FUN_0043904c) and the combat code all
 * read the tables at [type * 2 + 0x7a1448[type]].
 */
export const unitStat = (
  gd: GameData,
  armament: number,
  table: UnitTable,
  k: Kind
) => gd.units[table][k][unitColumn(armament, k)];
