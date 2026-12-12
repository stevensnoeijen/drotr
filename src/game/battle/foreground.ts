import type { Building } from '../data/gamedata';
import { TILE_PX } from '../formats/map';
import type { StructureState } from './structures';

/**
 * The parts of a castle that stand above the ground: the wall over a gate and
 * the battlements on the near side of each tower. The terrain already shows
 * them, but DRACULA.EXE draws them once more over the units (FUN_004118e0,
 * right after its loop over the units), from masked art in BATTLE.ART,
 * so units pass under the gate and stand behind the battlements.
 */
export interface ForegroundTile {
  /** County tile. */
  x: number;
  y: number;
  /** Top-left of its 40x40 px art in BATTLE.ART. */
  src: { x: number; y: number };
}

type At = readonly [x: number, y: number];

/** A rectangle of art tiles that goes over a building. */
interface Piece {
  src: At;
  size: At;
}

/** The crumbled wall over a gate, the row below the intact one (FUN_00411500). */
const GATE_DAMAGED: Piece = { src: [0x140, 0xf00], size: [3, 1] };

const PIECES = {
  /** The wall over a gate. */
  gate: { src: [0x140, 0xed8], size: [3, 1] },
  /** Towers left and right of a stronghold's gate, joined to the wall. */
  gateTowerLeft: { src: [0x140, 0xf50], size: [2, 2] },
  gateTowerRight: { src: [0x140, 0xfa0], size: [2, 2] },
  /** A tower in a wall that runs on at its foot. */
  wallTower: { src: [0x140, 0xf28], size: [2, 1] },
  /** A tower in a side wall. */
  sideTower: { src: [0x13, 0xe72], size: [2, 2] },
  /** The back of a fortification's gate tower, where its door is. */
  gateTowerBack: { src: [0x230, 0xff0], size: [1, 2] },
  /** The front of a tower with its door at the bottom left. */
  doorTower: { src: [0x190, 0xff0], size: [2, 1] },
  /** A tower standing on its own, in two parts: its left column and the right top. */
  loneTowerLeft: { src: [0x1e0, 0xff0], size: [1, 2] },
  loneTowerRight: { src: [0x208, 0xff0], size: [1, 1] },
} satisfies Record<string, Piece>;

type Layout = Partial<Record<keyof typeof PIECES, readonly At[]>>;

/**
 * Where each piece goes, in tiles from the building's corner, per kind and
 * style (the constructor at 0x40f1f0). Bridges have none, and the
 * fortification styles missing here get no positions in the EXE either.
 */
const LAYOUTS: Partial<Record<number, readonly Layout[]>> = {
  1: Array.from({ length: 3 }, () => ({
    loneTowerLeft: [[0, 1]],
    loneTowerRight: [[1, 1]],
  })),
  2: [
    {
      gate: [[4, 8]],
      gateTowerBack: [
        [3, 7],
        [8, 7],
      ],
    },
    {
      gate: [[5, 12]],
      gateTowerBack: [
        [4, 11],
        [9, 11],
      ],
      doorTower: [[10, 2]],
    },
    {
      gate: [[7, 16]],
      gateTowerBack: [
        [6, 15],
        [11, 15],
      ],
      doorTower: [
        [13, 2],
        [3, 2],
      ],
    },
  ],
  3: [
    {
      gate: [[9, 18]],
      gateTowerLeft: [[7, 17]],
      gateTowerRight: [[12, 17]],
      wallTower: [
        [6, 2],
        [14, 2],
      ],
    },
    {
      gate: [[14, 24]],
      gateTowerLeft: [[12, 23]],
      gateTowerRight: [[17, 23]],
      wallTower: [
        [10, 2],
        [19, 2],
      ],
      sideTower: [
        [3, 17],
        [26, 17],
      ],
    },
    {
      gate: [
        [19, 37],
        [19, 24],
      ],
      gateTowerLeft: [[17, 36]],
      gateTowerRight: [[22, 36]],
      wallTower: [
        [6, 10],
        [13, 2],
        [26, 2],
        [33, 10],
      ],
      gateTowerBack: [
        [18, 23],
        [23, 23],
      ],
      doorTower: [
        [15, 10],
        [25, 10],
      ],
      sideTower: [
        [5, 27],
        [34, 27],
      ],
    },
    {
      gate: [[13, 22]],
      gateTowerLeft: [[11, 21]],
      gateTowerRight: [[16, 21]],
      wallTower: [
        [10, 6],
        [18, 6],
      ],
    },
    {
      gate: [[18, 28]],
      gateTowerLeft: [[16, 27]],
      gateTowerRight: [[21, 27]],
      wallTower: [
        [14, 6],
        [23, 6],
      ],
      sideTower: [
        [7, 21],
        [30, 21],
      ],
    },
    {
      gate: [
        [23, 41],
        [23, 28],
      ],
      gateTowerLeft: [[21, 40]],
      gateTowerRight: [[26, 40]],
      wallTower: [
        [10, 14],
        [17, 6],
        [30, 6],
        [37, 14],
      ],
      gateTowerBack: [
        [22, 27],
        [27, 27],
      ],
      doorTower: [
        [19, 14],
        [29, 14],
      ],
      sideTower: [
        [9, 31],
        [38, 31],
      ],
    },
  ],
};

/**
 * The tiles of a building to draw over the units, given the state of each
 * county tile (undefined: nothing stands there). Like in the EXE
 * (FUN_00411500) only the wall over a gate has damaged art, and nothing is
 * left standing of a ruin, tile by tile.
 */
export function foregroundTiles(
  b: Building,
  stateAt: (x: number, y: number) => StructureState | undefined
): ForegroundTile[] {
  const layout = LAYOUTS[b.kind]?.[b.style];
  if (!layout) return [];
  const tiles: ForegroundTile[] = [];
  for (const name of Object.keys(layout) as (keyof Layout)[]) {
    const { src, size } = PIECES[name];
    for (const [px, py] of layout[name]!) {
      for (let i = 0; i < size[0]; i++) {
        for (let j = 0; j < size[1]; j++) {
          const x = b.x + px + i;
          const y = b.y + py + j;
          const state = stateAt(x, y);
          if (state === undefined || state === 2) continue;
          const from = name === 'gate' && state ? GATE_DAMAGED.src : src;
          tiles.push({
            x,
            y,
            src: { x: from[0] + i * TILE_PX, y: from[1] + j * TILE_PX },
          });
        }
      }
    }
  }
  return tiles;
}
