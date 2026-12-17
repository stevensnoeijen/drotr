import { flagsAt } from '~/engine/grid/cell-grid';
import type { FogGrid } from '~/engine/grid/fog';
import type { Passable } from '~/engine/grid/pathfinding';
import { alive, type UnitEntity } from '~/engine/units/entity';
import { isElevated, type Terrain, type UnitRules } from '~/engine/units/rules';
import type { World } from 'miniplex';

import {
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_WALL,
  isBlocked,
  TILE_PX,
  type CountyMap,
} from '../formats/map';

/** Cells a unit may walk on: not terrain, wall or shut gate. */
export const passableOn =
  (map: CountyMap): Passable =>
  (x, y) =>
    !isBlocked(map, x, y);

/**
 * Towers and walls: a shooter standing inside a building (cell flag
 * 0x100000: a tower top or wall walk) reaches and sees further, and a wall
 * cell (0x80000) on the line of fire covers the target.
 */
export const battleTerrain = (map: CountyMap): Terrain => ({
  elevated: (x, y) => (flagsAt(map, x, y) & CELL_ELEVATED) !== 0,
  wall: (x, y) => (flagsAt(map, x, y) & CELL_WALL) !== 0,
});

/** Tower doorways: cell flag 0x80000 without the 0x40000 wall bit (walls are 0xc0000, the inside 0x100000). */
export const doorwayOn =
  (map: CountyMap): Passable =>
  (x, y) =>
    (flagsAt(map, x, y) & (CELL_BLOCKED | CELL_WALL)) === CELL_WALL;

/** Sight in tiles for the shadow of war: FUN_00450fa0 gets 4 from its callers, +1 for most units, +2 crossbowmen/knights, +4 catapult/cannon. */
export const sightTiles = (type: number) =>
  4 + (type === 1 || type === 3 ? 2 : type === 6 || type === 7 ? 4 : 1);

/** How far a unit lifts the shadow of war, in tiles: standing in a building adds 2 (FUN_004571c0). */
export const revealTiles = (e: UnitEntity, rules: UnitRules) =>
  sightTiles(e.unit!.type) + (isElevated(e, rules) ? 2 : 0);

/**
 * The shadow of war every battle tick: land in sight goes back to known land (FUN_00450510 turns every 0 into 1),
 * then our living units clear their sight again (FUN_00450fa0), so only what they see now is in sight. The fog
 * counts as changed only when a tile ends up different, so its views redraw only when it moves.
 */
export function revealSystem(
  world: World<UnitEntity>,
  fog: FogGrid,
  rules: UnitRules
): void {
  const before = fog.cells.slice();
  const version = fog.version;
  fog.fadeSight();
  for (const e of world.with('position', 'unit')) {
    if (e.unit.side !== 0 || !alive(e)) continue;
    fog.reveal(
      Math.floor(e.position.x / TILE_PX),
      Math.floor(e.position.y / TILE_PX),
      revealTiles(e, rules)
    );
  }
  if (fog.cells.every((c, i) => c === before[i])) fog.version = version;
}
