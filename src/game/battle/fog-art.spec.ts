import { describe, expect, it } from 'vitest';

import { rect } from '~/engine/assets/art-library';
import { Fog, FogGrid } from '~/engine/grid/fog';

import { ALL_KNOWN } from '../campaign/known-land';
import { TILE_GRID } from '../formats/map';
import {
  BLACK_PIECES,
  fogBorder,
  fogEdgePiece,
  fogOrBorder,
  fogTilePieces,
  inSight,
  NO_PIECE,
  roofFog,
  SHADE_PIECES,
  type FogAt,
} from './fog-art';

const tile = (x: number, y: number) => rect(x, y, x + 40, y + 40);

/** Neighbour offsets by the bits of FUN_00451960. */
const BITS: Record<number, [number, number]> = {
  0x1: [-1, -1],
  0x2: [0, -1],
  0x4: [1, -1],
  0x8: [-1, 0],
  0x20: [1, 0],
  0x40: [-1, 1],
  0x80: [0, 1],
  0x100: [1, 1],
};

/** Tile (0, 0) in sight with the neighbours of `mask` at `other`, the rest in sight. */
function around(mask: number, other: Fog): FogAt {
  return (x, y) => {
    for (const [bit, [dx, dy]] of Object.entries(BITS)) {
      if (x === dx && y === dy) return mask & Number(bit) ? other : Fog.Seen;
    }
    return Fog.Seen;
  };
}

describe('fog pieces in BATTLE.ART', () => {
  it('has the rects of FUN_00415550', () => {
    expect(SHADE_PIECES[4]).toEqual(rect(480, 3840, 520, 3880));
    expect(BLACK_PIECES[4]).toEqual(rect(480, 3720, 520, 3760));
    expect(SHADE_PIECES[0]).toEqual(tile(440, 3800));
    expect(SHADE_PIECES[8]).toEqual(tile(520, 3880));
    expect(SHADE_PIECES[9]).toEqual(tile(560, 3800));
    expect(SHADE_PIECES[10]).toEqual(tile(600, 3800));
    expect(SHADE_PIECES[11]).toEqual(tile(560, 3840));
    expect(SHADE_PIECES[12]).toEqual(tile(600, 3840));
    expect(SHADE_PIECES[14]).toEqual(tile(560, 3880));
    expect(SHADE_PIECES[15]).toEqual(tile(600, 3880));
    expect(BLACK_PIECES[9]).toEqual(tile(560, 3680));
    expect(BLACK_PIECES[15]).toEqual(tile(600, 3760));
    expect(SHADE_PIECES[NO_PIECE]).toBeUndefined();
    expect(BLACK_PIECES[NO_PIECE]).toBeUndefined();
    expect(SHADE_PIECES).toHaveLength(16);
  });
});

describe('fogEdgePiece (FUN_00451960)', () => {
  const STAGE_1: [number, number][] = [
    [0x2, 1],
    [0x8, 3],
    [0xa, 0],
    [0x20, 5],
    [0x22, 2],
    [0x2a, 4],
    [0x80, 7],
    [0x88, 6],
    [0xa0, 8],
    // No piece: N+S, W+E, all four sides, three sides with S, none at all.
    [0x82, NO_PIECE],
    [0x28, NO_PIECE],
    [0xaa, NO_PIECE],
    [0x8a, NO_PIECE],
    [0xa8, NO_PIECE],
    [0xa2, NO_PIECE],
    [0, NO_PIECE],
  ];
  const STAGE_2: [number, number][] = [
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
  ];
  /** Corners that no stage-2 entry names keep the stage-1 piece. */
  const FALL_THROUGH: [number, number][] = [
    [0x3, 1],
    [0x7, 1],
    [0x2b, 4],
    [0x1a0, 8],
    [0x83, NO_PIECE],
    [0x5, NO_PIECE],
  ];

  it.each([...STAGE_1, ...STAGE_2, ...FALL_THROUGH])(
    'neighbour mask %i gives piece %i in both modes',
    (mask, piece) => {
      // Mode 0 counts tiles not in sight (known or unexplored)...
      expect(fogEdgePiece(around(mask, Fog.Known), 0, 0, 0, Fog.Seen)).toBe(
        piece
      );
      expect(
        fogEdgePiece(around(mask, Fog.Unexplored), 0, 0, 0, Fog.Seen)
      ).toBe(piece);
      // ...mode 1 only unexplored ones.
      expect(
        fogEdgePiece(around(mask, Fog.Unexplored), 0, 0, 1, Fog.Unexplored)
      ).toBe(piece);
      expect(
        fogEdgePiece(around(mask, Fog.Known), 0, 0, 1, Fog.Unexplored)
      ).toBe(NO_PIECE);
    }
  );
});

describe('fogTilePieces (FUN_00451de0)', () => {
  /** A 3x3 grid from rows of fog levels, the border unexplored. */
  const grid = (rows: Fog[][]): FogAt => {
    const fog = new FogGrid(3);
    rows.forEach((row, y) => row.forEach((f, x) => (fog.cells[x * 3 + y] = f)));
    return fogOrBorder(fog, Fog.Unexplored);
  };

  it('fills unexplored land black', () => {
    expect(fogTilePieces(() => Fog.Unexplored, 5, 5)).toEqual(['black']);
  });

  it('shades known land whole, whatever is around it, with a black edge by unexplored land', () => {
    expect(fogTilePieces(() => Fog.Known, 5, 5)).toEqual([SHADE_PIECES[4]]);
    const at = grid([
      [1, 1, 1],
      [1, 1, 1],
      [1, 2, 1],
    ]);
    expect(fogTilePieces(at, 1, 1)).toEqual([SHADE_PIECES[4], BLACK_PIECES[7]]);
  });

  it('draws nothing on land in sight among land in sight', () => {
    expect(fogTilePieces(() => Fog.Seen, 5, 5)).toEqual([]);
  });

  it('bites a tile in sight with shade from known land and black from unexplored land', () => {
    const at = grid([
      [0, 1, 0],
      [0, 0, 0],
      [0, 2, 0],
    ]);
    // Known to the N, unexplored to the S: N+S counts for the shade (none),
    // only S for the black.
    expect(fogTilePieces(at, 1, 1)).toEqual([BLACK_PIECES[7]]);
    const nw = grid([
      [1, 1, 0],
      [2, 0, 0],
      [0, 0, 0],
    ]);
    expect(fogTilePieces(nw, 1, 1)).toEqual([SHADE_PIECES[0], BLACK_PIECES[3]]);
  });

  it('reads the border off the map', () => {
    const fog = new FogGrid(3, Fog.Seen);
    expect(fogTilePieces(fogOrBorder(fog, Fog.Unexplored), 0, 1)).toEqual([
      SHADE_PIECES[3],
      BLACK_PIECES[3],
    ]);
    expect(fogTilePieces(fogOrBorder(fog, Fog.Known), 0, 1)).toEqual([
      SHADE_PIECES[3],
    ]);
    expect(fogTilePieces(fogOrBorder(fog, Fog.Known), 1, 1)).toEqual([]);
  });
});

describe('fogBorder', () => {
  it('is known land in our own county or a county all known, else unexplored', () => {
    expect(fogBorder(true, undefined)).toBe(Fog.Known);
    expect(fogBorder(false, ALL_KNOWN)).toBe(Fog.Known);
    expect(fogBorder(false, undefined)).toBe(Fog.Unexplored);
    const partly = new FogGrid(TILE_GRID, Fog.Known);
    partly.cells[5] = Fog.Unexplored;
    expect(fogBorder(false, partly.encodeRuns())).toBe(Fog.Unexplored);
  });
});

describe('castle parts and roofs over the units', () => {
  const fog = new FogGrid(4, Fog.Known);
  fog.cells[1 * 4 + 1] = Fog.Seen; // tile (1, 1)
  fog.cells[3 * 4 + 0] = Fog.Unexplored; // tile (3, 0)
  const at = fogOrBorder(fog, Fog.Known);

  it('shows castle parts only on land in sight (FUN_00411500)', () => {
    const parts = [
      { x: 1, y: 1, src: { x: 0, y: 0 } },
      { x: 2, y: 1, src: { x: 40, y: 0 } },
      { x: 3, y: 0, src: { x: 80, y: 0 } },
    ];
    expect(inSight(parts, at)).toEqual([parts[0]]);
  });

  it("gives a roof its tile's fog, cut to the columns the roof covers", () => {
    const roof = [
      // A whole tile on known land.
      { x: 2, y: 1, src: tile(0, 0) },
      // The left column of a house, 7 px in, on unexplored land.
      { x: 3 + 7 / 40, y: 0, src: rect(7, 0, 40, 40) },
    ];
    expect(roofFog(roof, at)).toEqual([
      { x: 2, y: 1, black: false, src: SHADE_PIECES[4] },
      // with a black inner corner from the unexplored tile to the NE
      { x: 2, y: 1, black: false, src: BLACK_PIECES[11] },
      {
        x: 3 + 7 / 40,
        y: 0,
        black: true,
        src: rect(7, 0, 40, 40),
      },
    ]);
    // A roof in sight below known land gets the N edge piece, cut.
    const north = new FogGrid(4, Fog.Seen);
    north.cells[1 * 4 + 0] = Fog.Known; // tile (1, 0)
    const n = SHADE_PIECES[1]!;
    expect(
      roofFog(
        [{ x: 1.5, y: 1, src: rect(20, 0, 40, 40) }],
        fogOrBorder(north, Fog.Seen)
      )
    ).toEqual([
      {
        x: 1.5,
        y: 1,
        black: false,
        src: rect(n.x + 20, n.y, n.x + 40, n.y + 40),
      },
    ]);
  });
});
