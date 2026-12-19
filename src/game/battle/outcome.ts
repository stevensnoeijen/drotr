import type { World } from 'miniplex';

import { alive } from '~/engine/units/entity';

import type { Army, BuildingDamage, UnitPosition } from '../campaign/state';
import { tidyConditions, type Conditions } from '../campaign/unit-condition';
import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';

export interface BattleResult {
  winner: 0 | 1;
  survivors: [Army, Army];
  /** The survivors' wounds and blows per side, in the order they were deployed (FUN_00448cbd keeps their records). */
  conditions: [Conditions | undefined, Conditions | undefined];
  /** What is left of the damaged buildings. */
  damage: Record<number, BuildingDamage>;
  /** The county's battle fog as the battle leaves it, to keep for the next battle there (`knownAfter`). */
  fog?: string;
  /** Where our living units stand, to start the next battle in the county from if it is ours (FUN_00448cbd). */
  positions: UnitPosition[];
}

/**
 * How a battle ended: the living units per side, their wounds and blows,
 * the state of the damaged buildings, the land the battle leaves known, and
 * where our units stand.
 */
export function battleResult(
  world: World<BattleEntity>,
  winner: 0 | 1,
  damage: Record<number, BuildingDamage>,
  fog?: string
): BattleResult {
  const survivors: [Army, Army] = [{}, {}];
  const conditions: [Conditions, Conditions] = [{}, {}];
  const positions: UnitPosition[] = [];
  for (const e of world.with('unit', 'health')) {
    if (!alive(e)) continue;
    const k = e.kind!;
    const side = e.unit.side;
    survivors[side][k] = (survivors[side][k] ?? 0) + 1;
    (conditions[side][k] ??= []).push({
      hp: e.health.hp / e.health.max,
      blows: e.blows ?? 0,
    });
    // A unit walking between cells is kept in the cell it is passing through.
    if (side === 0 && e.position)
      positions.push({
        kind: k,
        x: Math.floor(e.position.x / CELL_PX),
        y: Math.floor(e.position.y / CELL_PX),
        ...(e.hold && { hold: true }),
        ...(e.mind && { mind: e.mind }),
      });
  }
  return {
    winner,
    survivors,
    conditions: [
      tidyConditions(conditions[0], survivors[0]),
      tidyConditions(conditions[1], survivors[1]),
    ],
    damage,
    fog,
    positions,
  };
}
