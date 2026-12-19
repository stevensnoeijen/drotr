import { rect, type Rect } from '~/engine/assets/art-library';
import { Fog, type FogGrid } from '~/engine/grid/fog';

import { battleFog } from '../campaign/known-land';
import { TILE_PX } from '../formats/map';

/**
 * How DRACULA.EXE draws the shadow of war on the battle map (FUN_00451de0):
 * per tile, by its fog level, masked 40x40 pieces from BATTLE.ART that round
 * off the edges between the levels, with a checker shade over known land.
 */

/** The fog level of any tile, off the map included. */
export type FogAt = (x: number, y: number) => Fog;

/** The piece number FUN_00451960 gives when no piece is drawn. */
export const NO_PIECE = 13;
/** The piece that covers the whole tile. */
export const WHOLE_TILE = 4;

/**
 * The 16-byte RECT tables filled at the end of FUN_00415550: pieces 0-8 are a
 * 3x3 grid (`col + 3 * row`: NW corner, N, NE, W, whole tile, E, SW, S, SE),
 * 9-12, 14 and 15 inner corners beside it, and 13 none.
 */
function pieceRects(top: number): readonly (Rect | undefined)[] {
  const at = (x: number, y: number) => rect(x, y, x + TILE_PX, y + TILE_PX);
  const rects: (Rect | undefined)[] = [];
  for (let i = 0; i < 9; i++) {
    rects[i] = at(440 + TILE_PX * (i % 3), top + TILE_PX * Math.floor(i / 3));
  }
  rects[9] = at(560, top);
  rects[10] = at(600, top);
  rects[11] = at(560, top + TILE_PX);
  rects[12] = at(600, top + TILE_PX);
  rects[NO_PIECE] = undefined;
  rects[14] = at(560, top + 2 * TILE_PX);
  rects[15] = at(600, top + 2 * TILE_PX);
  return rects;
}

/** The checker shade (every other pixel RGB(9,5,4)), the table at 0x7a09d0. */
export const SHADE_PIECES = pieceRects(3800);
/** The same shapes in solid near-black, the table at 0x787f00. */
export const BLACK_PIECES = pieceRects(3680);

// Neighbour bits of FUN_00451960 (N is (x, y - 1), W is (x - 1, y)).
const NW = 0x1;
const N = 0x2;
const NE = 0x4;
const W = 0x8;
const E = 0x20;
const SW = 0x40;
const S = 0x80;
const SE = 0x100;
const NEIGHBOURS: readonly (readonly [dx: number, dy: number, bit: number])[] =
  [
    [-1, -1, NW],
    [0, -1, N],
    [1, -1, NE],
    [-1, 0, W],
    [1, 0, E],
    [-1, 1, SW],
    [0, 1, S],
    [1, 1, SE],
  ];

/**
 * Stage 1, from the four sides alone (jump table 0x451cdc). Any other set,
 * including N+S, W+E, all four sides and three sides with S, gives no piece.
 */
const BY_SIDES = new Map<number, number>([
  [N, 1],
  [W, 3],
  [N | W, 0],
  [E, 5],
  [N | E, 2],
  [N | W | E, 4],
  [S, 7],
  [W | S, 6],
  [E | S, 8],
]);

/** Stage 2, from all eight: these exact sets replace the stage-1 piece (jump tables 0x451cf8, 0x451d18). */
const BY_ALL = new Map<number, number>([
  [0x1, 12],
  [0x4, 11],
  [0xc, 0],
  [0x42, 0],
  [0x46, 0],
  [0x4c, 0],
  [0x21, 2],
  [0x102, 2],
  [0x103, 2],
  [0x121, 2],
  [0x40, 10],
  [0x44, 14],
  [0x60, 8],
  [0x64, 8],
  [0x84, 8],
  [0xc4, 8],
  [0x81, 6],
  [0x108, 6],
  [0x109, 6],
  [0x181, 6],
  [0x100, 9],
  [0x101, 15],
]);

const SIDES = N | W | E | S;

/**
 * The piece for tile (x, y) from its 8 neighbours (FUN_00451960, 0x451960).
 * A neighbour counts when its fog differs from `value` (mode 0) or equals it
 * (mode 1). Returns 0-15, `NO_PIECE` (13) for none.
 */
export function fogEdgePiece(
  at: FogAt,
  x: number,
  y: number,
  mode: 0 | 1,
  value: Fog
): number {
  let m = 0;
  for (const [dx, dy, bit] of NEIGHBOURS) {
    const f = at(x + dx, y + dy);
    if (mode === 0 ? f !== value : f === value) m |= bit;
  }
  return BY_ALL.get(m) ?? BY_SIDES.get(m & SIDES) ?? NO_PIECE;
}

/** What is drawn on a tile: a BATTLE.ART piece, or the solid black fill of unexplored land. */
export type FogPiece = Rect | 'black';

/**
 * What FUN_00451de0 (0x451de0) draws on tile (x, y), in order: a solid black
 * fill where unexplored; the whole checker shade then the black edge piece on
 * known land; the shade edge piece then the black edge piece where in sight.
 * Shade edges bite in from land that is not in sight, black ones from
 * unexplored land.
 */
export function fogTilePieces(at: FogAt, x: number, y: number): FogPiece[] {
  const f = at(x, y);
  if (f === Fog.Unexplored) return ['black'];
  const shade =
    f === Fog.Known ? WHOLE_TILE : fogEdgePiece(at, x, y, 0, Fog.Seen);
  const black = fogEdgePiece(at, x, y, 1, Fog.Unexplored);
  return [SHADE_PIECES[shade], BLACK_PIECES[black]].filter(
    (r): r is Rect => r !== undefined
  );
}

/**
 * The fog of the one-tile border round the map, which the EXE's 130x130 grid
 * holds and FUN_00451960 reads for the map's edge tiles. Only filling the
 * whole grid writes it, so it is known land when the battle is in our own
 * county (FUN_0044a4e0) or the county's kept grid has no unexplored tile left
 * (a county we won, FUN_00449017, or the spies' map, FUN_004493fc), and
 * unexplored otherwise. Nothing in a battle changes it: the reveal
 * (FUN_00450fa0) stops at the map's edge.
 */
export function fogBorder(ownCounty: boolean, kept: string | undefined): Fog {
  return battleFog(kept, ownCounty).cells.includes(Fog.Unexplored)
    ? Fog.Unexplored
    : Fog.Known;
}

/** The fog of a tile on the map, or the border's off it. */
export const fogOrBorder =
  (fog: FogGrid, border: Fog): FogAt =>
  (x, y) =>
    x >= 0 && y >= 0 && x < fog.size && y < fog.size
      ? (fog.cells[x * fog.size + y] as Fog)
      : border;

/** The tiles of a list that are in sight: castle parts over the units show only there (FUN_00411500). */
export const inSight = <T extends { x: number; y: number }>(
  tiles: readonly T[],
  at: FogAt
): T[] => tiles.filter((t) => at(t.x, t.y) === Fog.Seen);

/**
 * A fog piece over part of a tile: `src` is its BATTLE.ART rect, or for the
 * black fill (`black`) the rect within a 40x40 tile. At tile `x` (which may
 * have a fraction), `y`.
 */
export interface CutFogPiece {
  x: number;
  y: number;
  black: boolean;
  src: Rect;
}

/**
 * The fog over the roofs, which the remake draws over the units. In the EXE
 * roofs are map tiles under the fog, so each roof piece gets its tile's fog
 * pieces, cut to the columns of the tile the roof covers.
 */
export function roofFog(
  roof: readonly { x: number; y: number; src: Rect }[],
  at: FogAt
): CutFogPiece[] {
  return roof.flatMap(({ x, y, src }) => {
    const tx = Math.floor(x);
    const left = Math.round((x - tx) * TILE_PX);
    const right = left + src.w;
    return fogTilePieces(at, tx, y).map((p) =>
      p === 'black'
        ? { x, y, black: true, src: rect(left, 0, right, TILE_PX) }
        : {
            x,
            y,
            black: false,
            src: rect(p.x + left, p.y, p.x + right, p.y + TILE_PX),
          }
    );
  });
}
