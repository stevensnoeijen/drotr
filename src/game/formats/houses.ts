import type { Building } from '../data/gamedata';

/** The tiles [x0, y0, x1, y1) a house takes up, from its castle's corner. */
export type HouseRect = readonly [
  x0: number,
  y0: number,
  x1: number,
  y1: number,
];

/**
 * The houses in a castle's courtyard, by kind and style. The EXE keeps them
 * as literal arguments: FUN_00412110 places the castle, then calls
 * FUN_00411e90(x0, y0, x1, y1, ...) for each house, which copies that
 * rectangle of BUILDING.MAP tiles from variant 1 (with its roof) or variant
 * 0 (open). The EXE has no calls for fortification styles 3-5, though their
 * templates do have houses. Those rectangles are derived: they are where
 * variant 1 holds, tile for tile, the same roofs as in the other styles.
 */
export const HOUSES: Partial<
  Record<number, Partial<Record<number, readonly HouseRect[]>>>
> = {
  // Fortifications.
  2: {
    0: [[2, 2, 8, 6]],
    1: [
      [3, 4, 9, 8],
      [9, 7, 13, 11],
    ],
    2: [
      [5, 4, 13, 8],
      [2, 9, 8, 13],
      [10, 9, 16, 13],
    ],
    // Derived from the template.
    3: [[4, 4, 10, 8]],
    4: [
      [5, 5, 11, 9],
      [11, 8, 15, 12],
    ],
    5: [
      [7, 5, 15, 9],
      [4, 10, 10, 14],
      [12, 10, 18, 14],
    ],
  },
  // Strongholds.
  3: {
    0: [
      [8, 5, 16, 9],
      [5, 11, 11, 15],
      [11, 11, 17, 15],
      [4, 6, 8, 10],
    ],
    1: [
      [9, 5, 15, 12],
      [16, 5, 22, 12],
      [5, 13, 13, 17],
      [19, 13, 27, 17],
      [13, 14, 19, 18],
      [11, 19, 15, 23],
      [17, 19, 21, 23],
    ],
    2: [
      [17, 4, 25, 8],
      [4, 14, 10, 21],
      [5, 22, 11, 26],
      [12, 28, 18, 32],
      [23, 28, 29, 32],
      [14, 32, 18, 36],
      [23, 32, 27, 36],
      [31, 23, 35, 27],
      [32, 12, 36, 16],
      [32, 16, 38, 23],
      [15, 12, 27, 19],
      [15, 19, 19, 23],
      [23, 19, 27, 23],
    ],
    3: [
      [12, 9, 20, 13],
      [9, 15, 15, 19],
      [15, 15, 21, 19],
      [8, 10, 12, 14],
    ],
    4: [
      [13, 9, 19, 16],
      [20, 9, 26, 16],
      [9, 17, 17, 21],
      [23, 17, 31, 21],
      [17, 18, 23, 22],
      [15, 23, 19, 27],
      [21, 23, 25, 27],
    ],
    5: [
      [21, 8, 29, 12],
      [8, 18, 14, 25],
      [9, 26, 15, 30],
      [16, 32, 22, 36],
      [27, 32, 33, 36],
      [18, 36, 22, 40],
      [27, 36, 31, 40],
      [35, 27, 39, 31],
      [36, 16, 40, 20],
      [36, 20, 42, 27],
      [19, 16, 31, 23],
      [19, 23, 23, 27],
      [27, 23, 31, 27],
    ],
  },
};

/** The houses of a building; none for bridges and towers. */
export const housesOf = (
  b: Pick<Building, 'kind' | 'style'>
): readonly HouseRect[] => HOUSES[b.kind]?.[b.style] ?? [];
