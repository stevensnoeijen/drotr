import { rect, type Rect } from '~/engine/assets/art-library';
import type { Point } from '~/engine/grid/pathfinding';
import { alive, type UnitEntity } from '~/engine/units/entity';

import type { Building } from '../data/gamedata';
import { housesOf } from '../formats/houses';
import {
  buildingTile,
  TILE_PX,
  tileSource,
  type PlacedTile,
} from '../formats/map';

/**
 * Where the roof lies in a house's rectangle, the same for every house in
 * the art: it ends this far from both sides, and the front wall and the
 * ground before it are the bottom row of tiles.
 */
const ROOF_SIDE_PX = 36;
/** The front wall is the upper half of the bottom row. */
const FRONT_WALL_PX = TILE_PX / 2;

/** A part of the roof: BATTLE.ART pixels at a county tile position (not always whole tiles). */
export interface RoofPiece {
  x: number;
  y: number;
  src: Rect;
}

/** A house on the battlefield. */
export interface House {
  /** What its roof and front wall cover, in world pixels. */
  area: Rect;
  /** The closed house like the EXE draws it, with the ground around it. */
  tiles: PlacedTile[];
  /** The roof alone, which goes over the units. */
  roof: RoofPiece[];
}

/**
 * The houses of the county's buildings, with their roofs from BUILDING.MAP
 * variant 1. They have no hit points, so a ruined castle still has them all
 * (FUN_00412110 places them whatever state the walls are in).
 */
export function findHouses(
  buildingMap: ArrayBuffer,
  list: Building[]
): House[] {
  const tileOf = buildingTile(buildingMap);
  return list.flatMap((b) =>
    housesOf(b).map(([x0, y0, x1, y1]) => {
      const area = rect(
        (b.x + x0) * TILE_PX + ROOF_SIDE_PX,
        (b.y + y0) * TILE_PX,
        (b.x + x1) * TILE_PX - ROOF_SIDE_PX,
        (b.y + y1 - 1) * TILE_PX + FRONT_WALL_PX
      );
      const tiles: PlacedTile[] = [];
      const roof: RoofPiece[] = [];
      for (let x = x0; x < x1; x++) {
        for (let y = y0; y < y1; y++) {
          const index = tileOf(1, b.src[0] + x, b.src[1] + y);
          tiles.push({ x: b.x + x, y: b.y + y, index });
          // Tile 0 is plain ground: there is no roof to put over the units.
          if (y === y1 - 1 || !index) continue;
          const left = x === x0 ? ROOF_SIDE_PX : 0;
          const right = x === x1 - 1 ? TILE_PX - ROOF_SIDE_PX : TILE_PX;
          const src = tileSource(index);
          roof.push({
            x: b.x + x + left / TILE_PX,
            y: b.y + y,
            src: rect(src.x + left, src.y, src.x + right, src.y + TILE_PX),
          });
        }
      }
      return { area, tiles, roof };
    })
  );
}

const inRect = (p: Point, area: Rect) =>
  p.x >= area.x &&
  p.y >= area.y &&
  p.x < area.x + area.w &&
  p.y < area.y + area.h;

const inArea = (p: Point, { area }: House) => inRect(p, area);

/** Which houses have their roof on. */
export interface Roofs {
  /** The houses with their roof on. */
  closed(): House[];
  /** Whether a world pixel lies under a roof: nothing there can be seen. */
  covers(p: Point): boolean;
  /** Whether a world pixel lies on a house, with its roof on or off. */
  isHouse(p: Point): boolean;
  /**
   * Takes the roof off the house under the mouse or a held finger (a world
   * pixel, null when it is elsewhere) and off every house one of the player's
   * living units is in, and puts all others back. Returns whether any roof
   * changed. A house whose middle lies in `centre` (the middle of the
   * screen, in world pixels) is open too.
   */
  update(
    pointer: Point | null,
    units: Iterable<UnitEntity>,
    centre?: Rect
  ): boolean;
}

/**
 * The roofs of the castle houses. In the original a house opens for good
 * once one of the player's units stands at its door (FUN_004571c0 calls
 * FUN_00412780). Opening it under the mouse, and closing it again, is a
 * design choice, as is opening the houses in the middle of the screen. The roofs change only what is seen, never where units walk.
 */
export function createRoofs(houses: readonly House[]): Roofs {
  let open = new Set<House>();
  return {
    closed: () => houses.filter((h) => !open.has(h)),
    covers: (p) => houses.some((h) => !open.has(h) && inArea(p, h)),
    isHouse: (p) => houses.some((h) => inArea(p, h)),
    update(pointer, units, centre) {
      const ours: Point[] = pointer ? [pointer] : [];
      for (const u of units) {
        if (u.unit?.side === 0 && u.position && alive(u)) ours.push(u.position);
      }
      const now = new Set(
        houses.filter(
          (h) =>
            ours.some((p) => inArea(p, h)) ||
            (centre &&
              inRect(
                { x: h.area.x + h.area.w / 2, y: h.area.y + h.area.h / 2 },
                centre
              ))
        )
      );
      const changed =
        now.size !== open.size || [...now].some((h) => !open.has(h));
      open = now;
      return changed;
    },
  };
}
