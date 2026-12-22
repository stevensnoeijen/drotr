import type { Point } from '~/engine/grid/pathfinding';
import type { UnitEntity, UnitStats } from '~/engine/units/entity';
import {
  OPEN_TERRAIN,
  stanceOf,
  type AttackAnimation,
  type Terrain,
  type UnitRules,
} from '~/engine/units/rules';
import type { StrikeRules } from '~/engine/units/strike';

import type { GameData, Kind } from '../data/gamedata';
import { CELL_GRID, CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import {
  BATTLE_TICK_SECONDS,
  MISS_SCATTER_CELLS,
  projectileKind,
  SHOT_SECONDS,
  SHOT_STEPS,
} from './projectiles';
import { isVeteran, VETERAN_FACTOR } from './veterans';

/** Reach of a melee unit, 1.6 cells (design choice). */
export const MELEE_REACH = CELL_PX * 1.6;
/**
 * Length of one battle frame of the original at normal game speed, in
 * seconds. The frame loop (FUN_0044f530) waits until 1000 / (10 + 0.206 *
 * slider) ms have passed (FUN_00421320), the slider running 0..97: 10 frames
 * a second at the slowest, 30 at the fastest and about 20 in the middle.
 */
export const FRAME_SECONDS = 0.05;
/**
 * An idle unit looks for an enemy when (unit index + frame counter) & 15 is
 * 0 (FUN_00456df0): once every 16 frames, the units taking turns. The
 * counter (0x7a0ad4, FUN_0044f530) actually wraps after 16, so some units
 * look twice in 17 frames.
 */
export const SCAN_FRAMES = 16;
/** Cells the target scan adds for a unit standing in a building (cell flag 0x100000), whatever its kind (FUN_00456df0). */
export const TOWER_SIGHT_BONUS = 4;

/**
 * How far an idle unit spots an enemy to attack, in cells along the longer
 * axis (FUN_00456df0): 2 * sight + 2 for the player's units, 2 * sight + 4
 * for the enemy's, and 4 more standing in a building. `sight` is the unit
 * table at 0x492560 (2..5). Juggernauts never look for targets.
 */
export function detectCells(e: UnitEntity, terrain: Terrain): number {
  if (e.unit!.type === 5) return 0;
  const { x, y } = e.position!;
  const inBuilding = terrain.elevated(
    Math.floor(x / CELL_PX),
    Math.floor(y / CELL_PX)
  );
  return (
    2 * e.stats!.sight +
    (e.unit!.side === 0 ? 2 : 4) +
    (inBuilding ? TOWER_SIGHT_BONUS : 0)
  );
}

/**
 * A selected player unit that is not on guard skips the 16-frame scan and
 * attacks an enemy in a cell next to it, checked every frame while idle
 * (FUN_00456df0 and FUN_004571c0: `+0x16c` set, state not 4). The idle tick
 * calls the melee routine FUN_00459ee0 for every unit type, so a catapult,
 * cannon or crossbowman strikes in melee (`damage` with `melee`). A
 * juggernaut is held to what `canAttack` lets it attack (siege equipment).
 */
export const adjacentOnly = (e: UnitEntity): boolean =>
  e.unit!.side === 0 && !!e.selected && !e.hold;

/** Siege equipment: the juggernaut (battering ram), catapult and cannon. */
export const isSiegeEquipment = (e: UnitEntity): boolean =>
  e.unit!.type >= 5 && e.unit!.type <= 7;

/**
 * A juggernaut only fights other siege equipment (design choice), besides
 * structures (see `createSiege`). Every other unit attacks anything.
 */
export const canAttack = (
  attacker: UnitEntity,
  defender: UnitEntity
): boolean => attacker.unit!.type !== 5 || isSiegeEquipment(defender);

/**
 * Attacks on structures, which only siege equipment makes (FUN_00455c10 to
 * FUN_00410eb0): attack + rand(6) + 1 damage. A juggernaut reaches the
 * next cell (FUN_0045ae40), the others fire from their normal range.
 */
export const STRIKE_RULES: StrikeRules = {
  reach: (e) => (e.unit!.type === 5 ? 1 : e.stats!.range),
  damage: (e, rand) => e.stats!.attack + Math.floor(rand() * 6) + 1,
};

/**
 * The juggernaut's ram (English build). While it rams, the unit update
 * (FUN_004571c0, state 7) moves its attack frame on by one each battle tick
 * until the last one, and FUN_0045ae40 starts a blow once it has reloaded:
 * the ram sound (0x4a) at the juggernaut, the frame back to 0, and a shot
 * that lands 4 ticks later (FUN_00455c10, `SHOT_STEPS`), as frame 4 shows.
 * In between it stays on the last frame, and it stands the moment it walks
 * or has nothing left to ram (FUN_004580e0, order byte 8). The frames are
 * one row, not one per facing (see `unitSheets`).
 */
export const RAM_ANIMATION: AttackAnimation = {
  fps: 1 / BATTLE_TICK_SECONDS,
  hold: true,
};
/** The frame of the ram that shows as its blow lands. */
export const RAM_HIT_FRAME = SHOT_STEPS;

/** Whether an order to attack `enemy` means anything to this selection: one unit that can is enough. */
export const anyCanAttack = (
  selected: readonly UnitEntity[],
  enemy: UnitEntity
): boolean => selected.some((u) => canAttack(u, enemy));

/**
 * A crossbowman standing in a building (cell flag 0x100000: a tower top or
 * wall walk) shoots 4 cells further at a target that is not in one
 * (FUN_0045a520). Other shooters get no such bonus.
 */
export const TOWER_REACH_BONUS = 4;
/** A* node budget for chasing a target (a full 256x256 search is 65536 nodes). */
export const CHASE_NODES = 6000;

/** Sides of the die a melee hit rolls on top of the attack (FUN_00459ee0). */
export const MELEE_ROLL = 6;
/** Sides of the die a shot that hits a unit rolls on top of the attack (FUN_00455c10). */
export const SHOT_ROLL = 10;
/** What a berserker adds to a melee roll (FUN_00459ee0) and loses of its defence when hit (FUN_0045b4d0). */
export const BERSERK_BONUS = 2;

/**
 * Damage of one hit. The attacker rolls its attack plus 1..6 in melee, 2
 * more when berserk (FUN_00459ee0), or its attack plus 1..10 for a shot that
 * hits a unit (FUN_00455c10). The unit hit takes that roll less its defence,
 * 2 less when berserk, and nothing when that leaves 0 or less (FUN_0045b4d0).
 *
 * Both roll functions also keep the attacker's counter of blows and shots
 * (unit+8): it goes up by one for every one rolled, and once it is above 15
 * (`isVeteran`) the whole roll, berserk bonus included and before the
 * defence, is multiplied by 1.25 and truncated (`__ftol`). Like them, this
 * counts the blow it rolls: the 16th is the first that gets the factor. The
 * shots of juggernauts, catapults and cannons take another path in the EXE
 * (FUN_00455c10 types 5, 6 and 7) that neither counts nor multiplies; their
 * blows in melee do.
 */
export function damage(
  attacker: BattleEntity,
  defender: UnitEntity,
  rand: () => number = Math.random,
  melee = false
): number {
  const shot = attacker.stats!.range > 0 && !melee;
  let roll =
    attacker.stats!.attack +
    1 +
    Math.floor(rand() * (shot ? SHOT_ROLL : MELEE_ROLL)) +
    (!shot && stanceOf(attacker) === 'berserk' ? BERSERK_BONUS : 0);
  if (!shot || !isSiegeEquipment(attacker)) {
    attacker.blows = (attacker.blows ?? 0) + 1;
    if (isVeteran(attacker)) roll = Math.trunc(roll * VETERAN_FACTOR);
  }
  const defence =
    defender.stats!.defence -
    (stanceOf(defender) === 'berserk' ? BERSERK_BONUS : 0);
  return Math.max(0, roll - defence);
}

/** Below this share of its hit points a unit walks one point of speed slower (FUN_004580e0). */
export const SLOW_HEALTH = 0.25;

/**
 * Walking speed in px/s. The movement function (FUN_004580e0) moves a unit
 * its `speed` (table 0x4924d0) in pixels every frame, so a point of speed is
 * 1 / FRAME_SECONDS = 20 px/s at normal game speed. "Seriously injured units
 * (hitpoints red) walk slowly" (help text): below 25% health a unit loses a
 * point, down to 1; catapults and cannons (types 6 and 7) do not slow down.
 */
export const walkSpeed = (e: UnitEntity): number => {
  const { type } = e.unit!;
  const speed = e.stats!.speed;
  const slowed =
    type !== 6 &&
    type !== 7 &&
    !!e.health &&
    e.health.hp < e.health.max * SLOW_HEALTH;
  return (slowed ? Math.max(1, speed - 1) : speed) / FRAME_SECONDS;
};

/**
 * Swordsmen and crossbowmen cover one cell, knights and siege engines
 * (types 3..7) a 2x2 block: FUN_00456510 marks 4 occupancy cells for them and
 * FUN_004222f0 checks all of them before a step.
 */
export const footprint = (type: number): number => (type >= 3 ? 2 : 1);

/**
 * "There is a small chance that your cannons explode by themselves" (help
 * text): one cannon shot in 1000 does 500 damage to the cannon and never
 * leaves it, at a unit (FUN_0045a520) and at a wall (FUN_0045ae40).
 */
export const misfires = (e: UnitEntity, rand: () => number): boolean =>
  e.unit!.type === 7 && rand() < 0.001;

/** A shot's accuracy factor at close range and for a shooter that is still learning (FUN_0045a520, constant 0x469240). */
export const SHOT_ACCURACY_BONUS = 1.25;

/** A shooter whose blow counter is below this gets the bonus (`0x45a960`). */
export const SHOT_NOVICE_BLOWS = 15;

/**
 * Factor on a shot's hit chance (FUN_0045a520): 1.25 when the target is
 * closer than half the firing reach (`0x45a949`), and 1.25 again while the
 * shooter's blow counter (unit+8) is below 15 (`0x45a960`). Siege equipment
 * never counts its shots, so its counter stays at 0 and it keeps the second
 * factor.
 */
export const shotAccuracyFactor = (
  e: BattleEntity,
  distance: number,
  reach: number
): number =>
  (distance < reach / 2 ? SHOT_ACCURACY_BONUS : 1) *
  ((e.blows ?? 0) < SHOT_NOVICE_BLOWS ? SHOT_ACCURACY_BONUS : 1);

/**
 * Frames a walker without a way on waits before it looks again. Boxed in it is
 * in state 0xb (FUN_004571c0), which tries the step again after 11 frames. When
 * it has room but every way is shut the EXE searches again each frame; the
 * remake waits the 100 frames after which state 0xb paths anew, or a crowd
 * at a gate spends the whole path budget on searches that find nothing.
 */
const RETRY_FRAMES = { boxedIn: 11, shut: 100 };

/**
 * Where a walker that is held up heads when its destination is taken or not
 * open ground (FUN_004580e0, FUN_00421a40(n) = rand % n):
 * - a one-cell unit with fewer than 4 of the 8 cells around it empty of
 *   units stays, a 2x2 one with fewer than 6 of the 12 around it;
 * - else the destination moves by rand(3) - 1 cells on each axis, for a 2x2
 *   unit by rand(5) - 2, kept 1 cell off the edge of the map;
 * - a one-cell unit's destination inside a building (0x100000) moves one cell
 *   along x instead, forwards if that is empty, else back if that is.
 */
export function takenGoal(
  size: number,
  goal: Point,
  room: number,
  taken: (c: Point) => boolean,
  rand: () => number,
  terrain: Terrain = OPEN_TERRAIN
): Point | undefined {
  if (size === 1 && terrain.elevated(goal.x, goal.y)) {
    return [1, -1]
      .map((d) => ({ x: goal.x + d, y: goal.y }))
      .find((c) => !taken(c));
  }
  if (room < (size === 1 ? 4 : 6)) return undefined;
  const off = () => Math.floor(rand() * (2 * size + 1)) - size;
  const keep = (v: number) =>
    Math.max(1, Math.min(CELL_GRID - 1 - size, v + off()));
  return { x: keep(goal.x), y: keep(goal.y) };
}

/** The rules the engine's unit systems run Dracula's battles with. */
export function draculaUnitRules(terrain: Terrain = OPEN_TERRAIN): UnitRules {
  return {
    cellPx: CELL_PX,
    gridSize: CELL_GRID,
    meleeReach: MELEE_REACH,
    detectCells: (e) => detectCells(e, terrain),
    canAttack,
    scanFrames: SCAN_FRAMES,
    adjacentOnly,
    frameSeconds: FRAME_SECONDS,
    chaseNodes: CHASE_NODES,
    retryFrames: RETRY_FRAMES,
    takenGoal: (e, goal, room, taken, rand) =>
      takenGoal(footprint(e.unit!.type), goal, room, taken, rand, terrain),
    elevatedReachBonus: (e) => (e.unit!.type === 1 ? TOWER_REACH_BONUS : 0),
    // A shooter on open ground whose line of fire crosses a wall cell
    // (0x80000) hits half as often; tower shooters are exempt (FUN_0045a520).
    coverAccuracyFactor: 0.5,
    shotAccuracyFactor,
    defaultAccuracy: 85,
    /**
     * Stances (unit field +0x14, set by the C / N / B buttons in FUN_0044ba30:
     * 0 coward, 1 normal, 2 berserk). When hit (FUN_0045b4d0) a coward not
     * under orders runs (FUN_004593f0) where the others turn on the attacker
     * (FUN_00459c80), and a unit breaks below 75% health (coward) or 25%
     * (normal); berserkers never do. The original reacts that way only to
     * crossbow bolts, and sends idle allies next to a unit hit by any shot
     * after the shooter; the remake reacts to melee hits instead (design,
     * pending a decision). Every stance spots enemies at the same range
     * (FUN_00456df0). How far a unit chases an enemy it picked itself is a
     * design choice: berserkers never let go.
     */
    stances: {
      coward: {
        leashFactor: 1.6,
        breakPoint: 0.75,
        fleesWhenHit: true,
      },
      normal: {
        leashFactor: 1.6,
        breakPoint: 0.25,
        fleesWhenHit: false,
      },
      berserk: {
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
    misfires,
    missScatterCells: MISS_SCATTER_CELLS,
    fleeCells: 10,
    animation: {
      walkFps: 10,
      attackFps: 12,
      attackOf: (type) => (type === 5 ? RAM_ANIMATION : undefined),
      dieSeconds: 0.6,
      // The original never clears a body: a dead unit keeps its slot and the
      // corpse pass (FUN_004559b0) draws its last death frame until the
      // battle ends.
      corpseSeconds: Infinity,
    },
    terrain,
  };
}

/** Frames of reload per unit of the reload table (FUN_0045a520, FUN_0045ae40: a unit fires once its counter passes `8 *` the entry). */
export const RELOAD_FRAMES_PER_ENTRY = 8;
/** Cells of firing reach per unit of the reach table (FUN_0045a520). */
export const REACH_CELLS_PER_ENTRY = 2;
/** A melee unit's reload in seconds (design choice; the blow's reload was not recovered). */
export const MELEE_RELOAD = 1.1;

/**
 * A unit's stats from the EXE unit tables, [base, upgraded]: the unit types
 * the armament level has upgraded fight with the upgraded column. A unit is a
 * shooter when its reload entry (0x4925a8) is above 0. Its firing reach is
 * `2 * 0x492518[type * 2 + level]` cells, and it fires again once the frames
 * since its last shot pass `8 *` the reload entry (FUN_0045a520). The EXE's
 * combat code reads the reload only from the base column, so an armament
 * upgrade leaves it alone. Defence is table 0x492440, read only by the hit
 * function FUN_0045b4d0; speed is table 0x4924d0, read only by the movement
 * function FUN_004580e0.
 */
export function unitStats(
  tables: GameData['units'],
  kind: Kind,
  upgraded = false
): UnitStats {
  const lvl = upgraded ? 1 : 0;
  const reloadEntry = tables.range[kind][0];
  const range = reloadEntry
    ? REACH_CELLS_PER_ENTRY * tables.statA[kind][lvl]
    : 0;
  return {
    hp: tables.hp[kind][lvl],
    attack: tables.attack[kind][lvl],
    accuracy: tables.accuracy[kind][lvl],
    defence: tables.defence[kind][lvl],
    range,
    speed: tables.speed[kind][lvl],
    reload: reloadEntry
      ? (RELOAD_FRAMES_PER_ENTRY * reloadEntry + 1) * FRAME_SECONDS
      : MELEE_RELOAD,
    sight: tables.statB[kind][lvl],
  };
}
