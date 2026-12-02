import type { UnitEvent } from '~/engine/units/systems';
import type { UnitStats } from '~/engine/units/entity';

import type { Army } from '../campaign/state';
import type { Kind } from '../data/gamedata';
import type { BattleEntity } from './entity';

/** Kills that make a veteran (design: the EXE's threshold was not recovered). */
export const VETERAN_KILLS = 3;

/**
 * "Your soldiers can become veterans if they are good fighters" (help
 * text): whether a unit has just earned its promotion.
 */
export const earnsVeteran = (e: BattleEntity): boolean =>
  !e.veteran && (e.kills ?? 0) >= VETERAN_KILLS;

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

/** Makes a unit a veteran: it fights with `stats` (the upgraded column) and keeps the wounds it has. */
export function promote(e: BattleEntity, stats: UnitStats): void {
  e.veteran = true;
  e.health!.hp += stats.hp - e.stats!.hp;
  e.health!.max = stats.hp;
  e.stats = stats;
}

/** Promotes the killers in this step's death events that earned it. */
export function veteranSystem(
  events: readonly UnitEvent[],
  veteranStats: (e: BattleEntity) => UnitStats
): void {
  for (const ev of events) {
    if (ev.kind !== 'death') continue;
    const killer = ev.killer as BattleEntity | undefined;
    if (killer && earnsVeteran(killer)) promote(killer, veteranStats(killer));
  }
}
