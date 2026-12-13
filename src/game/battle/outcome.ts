import type { World } from 'miniplex';

import { alive } from '~/engine/units/entity';

import type { Army, BuildingDamage } from '../campaign/state';
import type { BattleEntity } from './entity';
import { troopHealth } from './wounds';

export interface BattleResult {
  winner: 0 | 1;
  survivors: [Army, Army];
  /** Veterans among the survivors and the survivors' mean health, per side; what is left of the damaged buildings. */
  veterans: [Army, Army];
  health: [number, number];
  damage: Record<number, BuildingDamage>;
  /** The county's battle fog as the battle leaves it, to keep for the next battle there (`knownAfter`). */
  fog?: string;
}

/**
 * How a battle ended: the living units per side, the veterans among them,
 * each side's troop health, the state of the damaged buildings, and the
 * land the battle leaves known.
 */
export function battleResult(
  world: World<BattleEntity>,
  winner: 0 | 1,
  damage: Record<number, BuildingDamage>,
  fog?: string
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
  return {
    winner,
    survivors,
    veterans,
    health: [troopHealth(hp[0]), troopHealth(hp[1])],
    damage,
    fog,
  };
}
