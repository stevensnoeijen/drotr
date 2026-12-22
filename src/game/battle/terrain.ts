import { flagsAt } from '~/engine/grid/cell-grid';
import type { FogGrid } from '~/engine/grid/fog';
import type { Passable } from '~/engine/grid/pathfinding';
import { alive, type UnitEntity } from '~/engine/units/entity';
import { isElevated, type Terrain, type UnitRules } from '~/engine/units/rules';
import type { World } from 'miniplex';

import {
  CELL_BLOCKED,
  CELL_ELEVATED,
  CELL_STOPS_SHOT,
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
 * 0x100000: a tower top or wall walk) reaches and sees further, a wall cell
 * (0x80000) on the line of fire covers the target, and a cell with
 * 0x1000000 (a house wall, some county cells) stops the shot (FUN_0045a520).
 */
export const battleTerrain = (map: CountyMap): Terrain => ({
  elevated: (x, y) => (flagsAt(map, x, y) & CELL_ELEVATED) !== 0,
  wall: (x, y) => (flagsAt(map, x, y) & CELL_WALL) !== 0,
  stopsShot: (x, y) => (flagsAt(map, x, y) & CELL_STOPS_SHOT) !== 0,
});

/** Tower doorways: cell flag 0x80000 without the 0x40000 wall bit (walls are 0xc0000, the inside 0x100000). */
export const doorwayOn =
  (map: CountyMap): Passable =>
  (x, y) =>
    (flagsAt(map, x, y) & (CELL_BLOCKED | CELL_WALL)) === CELL_WALL;

/** How far a unit lifts the shadow of war, in tiles: its sight, 2 more standing in a building (FUN_004571c0 at 0x4572f5 into FUN_00450fa0). */
export const revealTiles = (e: UnitEntity, rules: UnitRules) =>
  e.stats!.sight + (isElevated(e, rules) ? 2 : 0);

/** The wider ring a unit only explores (FUN_00450560): its sight + 1, +2 for crossbowmen/knights, +4 for catapult/cannon. */
export const exploreTiles = (e: UnitEntity) => {
  const type = e.unit!.type;
  return (
    e.stats!.sight +
    1 +
    (type === 1 || type === 3 ? 2 : type === 6 || type === 7 ? 4 : 0)
  );
};

/**
 * The shadow of war every battle tick: land in sight goes back to known land (FUN_00450510 turns every 0 into 1),
 * then our living units explore their ring (FUN_00450560) and clear their sight again (FUN_00450fa0), so only what
 * they see now is in sight. The fog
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
    const tx = Math.floor(e.position.x / TILE_PX);
    const ty = Math.floor(e.position.y / TILE_PX);
    fog.explore(tx, ty, exploreTiles(e));
    fog.reveal(tx, ty, revealTiles(e, rules));
  }
  if (fog.cells.every((c, i) => c === before[i])) fog.version = version;
}
