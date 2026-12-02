import type { UnitEntity, UnitStats } from '~/engine/units/entity';
import {
  OPEN_TERRAIN,
  stanceOf,
  type Terrain,
  type UnitRules,
} from '~/engine/units/rules';

import type { GameData, Kind } from '../data/gamedata';
import { CELL_GRID, CELL_PX } from '../formats/map';
import {
  MISS_SCATTER_CELLS,
  projectileKind,
  SHOT_SECONDS,
} from './projectiles';

/** Reach of a melee unit, 1.6 cells (design choice). */
export const MELEE_REACH = CELL_PX * 1.6;
/**
 * How far an idle unit with the normal stance looks for a fight: 9 cells. The
 * EXE's idle scan was not recovered; this and the stance factors below are a
 * design choice built around its behaviour.
 */
export const SIGHT = 9 * CELL_PX;
/**
 * Standing in a building (cell flag 0x100000: a tower top or wall walk) adds
 * 4 cells to a shooter's target scan radius: range * 2 + 6 instead of + 2
 * (FUN_00456df0).
 */
export const TOWER_REACH_BONUS = 4;
/** A* node budget for chasing a target (a full 256x256 search is 65536 nodes). */
export const CHASE_NODES = 6000;

/**
 * Damage per hit from the EXE attack/defence tables. The original formula
 * was not recovered; this scaling is a design choice. Berserkers deal 2 more
 * damage (FUN_00459ee0) and have 2 less armour when hit (FUN_0045b4d0).
 */
export function damage(attacker: UnitEntity, defender: UnitEntity): number {
  const atk =
    attacker.stats!.attack + (stanceOf(attacker) === 'berserk' ? 2 / 1.5 : 0);
  const def =
    defender.stats!.defence - (stanceOf(defender) === 'berserk' ? 4 : 0);
  return Math.max(1, Math.round(atk * 1.5 + 1 - def / 2));
}

/**
 * Walking speed in px/s from the unit's `speed` stat (design scaling; see
 * `unitStats` for where that stat comes from).
 * "Seriously injured units (hitpoints red) walk slowly" (help text): below
 * 35% health they walk at half speed.
 */
export const walkSpeed = (e: UnitEntity): number =>
  (12 + e.stats!.speed * 5) *
  (e.health && e.health.hp < e.health.max * 0.35 ? 0.5 : 1);

/**
 * Swordsmen and crossbowmen cover one cell, knights and siege engines
 * (types 3..7) a 2x2 block: FUN_00456510 marks 4 occupancy cells for them and
 * FUN_004222f0 checks all of them before a step.
 */
export const footprint = (type: number): number => (type >= 3 ? 2 : 1);

/** The rules the engine's unit systems run Dracula's battles with. */
export function draculaUnitRules(terrain: Terrain = OPEN_TERRAIN): UnitRules {
  return {
    cellPx: CELL_PX,
    gridSize: CELL_GRID,
    meleeReach: MELEE_REACH,
    sight: SIGHT,
    chaseNodes: CHASE_NODES,
    elevatedReachBonus: TOWER_REACH_BONUS,
    // A shooter on open ground whose line of fire crosses a wall cell
    // (0x80000) hits half as often; tower shooters are exempt (FUN_0045a520).
    coverAccuracyFactor: 0.5,
    defaultAccuracy: 85,
    /**
     * Stances (unit field +0x14, set by the C / N / B buttons in FUN_0044ba30:
     * 0 coward, 1 normal, 2 berserk). When hit (FUN_0045b4d0) a coward not
     * under orders runs (FUN_004593f0) where the others turn on the attacker
     * (FUN_00459c80), and a unit breaks below 75% health (coward) or 25%
     * (normal); berserkers never do. How far each looks for a fight is a
     * design choice: cowards only shoot what is already in reach, berserkers
     * look 1.5x further and never let go.
     */
    stances: {
      coward: {
        sightFactor: 0,
        leashFactor: 1.6,
        breakPoint: 0.75,
        fleesWhenHit: true,
      },
      normal: {
        sightFactor: 1,
        leashFactor: 1.6,
        breakPoint: 0.25,
        fleesWhenHit: false,
      },
      berserk: {
        sightFactor: 1.5,
        leashFactor: Infinity,
        breakPoint: 0,
        fleesWhenHit: false,
      },
    },
    footprint,
    walkSpeed,
    damage,
    // Every shot flies a fixed number of battle ticks (FUN_00455c10); a miss
    // lands up to a tile off the aimed one (FUN_0045ae40).
    flightSeconds: SHOT_SECONDS,
    projectileKind,
    missScatterCells: MISS_SCATTER_CELLS,
    fleeCells: 10,
    animation: {
      walkFps: 10,
      attackFps: 12,
      dieSeconds: 0.6,
      corpseSeconds: 1.5,
    },
    terrain,
  };
}

/**
 * A unit's stats from the EXE unit tables, [base, upgraded]: veterans and the
 * unit types the armament level has upgraded fight with the upgraded column.
 * The EXE's combat code reads range (0x4925a8) only from the base column, so
 * an armament upgrade leaves it alone; a veteran's range comes from the
 * upgraded column (design). The `speed` stat comes from table 0x492440,
 * which later research shows is armour, not speed; walkSpeed still uses it
 * until the battle rules are matched to the EXE.
 */
export function unitStats(
  tables: GameData['units'],
  kind: Kind,
  veteran: boolean,
  upgraded = false
): UnitStats {
  const lvl = veteran || upgraded ? 1 : 0;
  const range = tables.range[kind][veteran ? 1 : 0];
  return {
    hp: tables.hp[kind][lvl],
    attack: tables.attack[kind][lvl],
    accuracy: tables.accuracy[kind][lvl],
    defence: tables.defence[kind][lvl],
    range,
    // Mounted knights move twice as fast (design).
    speed: tables.speed[kind][lvl] * (kind === 3 ? 2 : 1),
    reload: range ? (kind >= 6 ? 4 : 2.2) : 1.1,
  };
}
