import type { World } from 'miniplex';

import { alive } from '~/engine/units/entity';

import type { Army, BuildingDamage, UnitPosition } from '../campaign/state';
import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { isVeteran } from './veterans';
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
  /** Where our living units stand, to start the next battle in the county from if it is ours (FUN_00448cbd). */
  positions: UnitPosition[];
}

/**
 * How a battle ended: the living units per side, the veterans among them,
 * each side's troop health, the state of the damaged buildings, the land
 * the battle leaves known, and where our units stand.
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
  const positions: UnitPosition[] = [];
  for (const e of world.with('unit', 'health')) {
    if (!alive(e)) continue;
    const k = e.kind!;
    const side = e.unit.side;
    survivors[side][k] = (survivors[side][k] ?? 0) + 1;
    hp[side].push(e.health.hp / e.health.max);
    if (isVeteran(e)) veterans[side][k] = (veterans[side][k] ?? 0) + 1;
    // A unit walking between cells is kept in the cell it is passing through.
    if (side === 0 && e.position)
      positions.push({
        kind: k,
        x: Math.floor(e.position.x / CELL_PX),
        y: Math.floor(e.position.y / CELL_PX),
        ...(e.hold && { hold: true }),
      });
  }
  return {
    winner,
    survivors,
    veterans,
    health: [troopHealth(hp[0]), troopHealth(hp[1])],
    damage,
    fog,
    positions,
  };
}
