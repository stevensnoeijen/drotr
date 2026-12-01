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
