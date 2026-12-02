import type { World } from 'miniplex';

import { alive } from '~/engine/units/entity';

import type { Army } from '../campaign/state';
import type { Kind } from '../data/gamedata';
import type { BattleEntity } from './entity';
import { troopHealth } from './wounds';

export interface BattleResult {
  winner: 0 | 1;
  survivors: [Army, Army];
  /** Veterans among the survivors and the survivors' mean health, per side; buildings whose gate was broken. */
  veterans: [Army, Army];
  health: [number, number];
  damage: Record<number, 1 | 2>;
}

/**
 * How a battle ended: the living units per side (plus our units that left
 * the field), the veterans among them, each side's troop health, and the
 * buildings whose gate was broken.
 */
export function battleResult(
  world: World<BattleEntity>,
  winner: 0 | 1,
  left: Army,
  damage: Record<number, 1 | 2>
): BattleResult {
  const survivors: [Army, Army] = [{}, {}];
  const veterans: [Army, Army] = [{}, {}];
  const hp: [number[], number[]] = [[], []];
  for (const e of world.with('unit', 'health')) {
    if (!alive(e)) continue;
    const k = e.kind!;
    const side = e.unit.side;
    survivors[side][k] = (survivors[side][k] ?? 0) + 1;
    hp[side].push(e.health.hp / e.health.max);
    if (e.veteran) veterans[side][k] = (veterans[side][k] ?? 0) + 1;
  }
  for (const [k, n] of Object.entries(left)) {
    survivors[0][+k as Kind] = (survivors[0][+k as Kind] ?? 0) + (n ?? 0);
  }
  return {
    winner,
    survivors,
    veterans,
    health: [troopHealth(hp[0]), troopHealth(hp[1])],
    damage,
  };
}
