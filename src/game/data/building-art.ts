import { rect, type Rect } from '~/engine/assets/art-library';

/**
 * The small buildings on the county minimap, in COUNCIL.ART, as the EXE's
 * rect tables hold them (FUN_00431fc2): how they stand (0x751210) and lit up,
 * for the ones the mouse can act on (0x74f800). One minimap pixel is one tile.
 */
const CASTLES: Record<2 | 3, { plain: Rect[]; lit: Rect[] }> = {
  2: {
    plain: [
      rect(0x1a2, 0xc52, 0x1ad, 0xc5d),
      rect(0x1a2, 0xc5d, 0x1b1, 0xc6c),
      rect(0x1a2, 0xc6c, 0x1b4, 0xc7f),
      rect(0x1e9, 0xc52, 0x1f7, 0xc61),
      rect(0x1e9, 0xc61, 0x1fb, 0xc72),
      rect(0x1cb, 0xcc1, 0x1e0, 0xcd6),
    ],
    lit: [
      rect(0x1e9, 0xc72, 0x1f4, 0xc7d),
      rect(0x1e9, 0xc7d, 0x1f8, 0xc8c),
      rect(0x1e9, 0xc8c, 0x1fb, 0xc9f),
      rect(0x1e9, 0xc9f, 0x1f7, 0xcae),
      rect(0x1e9, 0xcae, 0x1fb, 0xcbf),
      rect(0x1e0, 0xcc1, 0x1f5, 0xcd6),
    ],
  },
  3: {
    plain: [
      rect(0x1a2, 0xc7f, 0x1b7, 0xc94),
      rect(0x1a2, 0xc94, 0x1c1, 0xcae),
      rect(0x1a2, 0xcae, 0x1cb, 0xcd6),
      rect(0x1cb, 0xca4, 0x1e9, 0xcc1),
      rect(0x1c2, 0xc82, 0x1e9, 0xca4),
      rect(0x1b8, 0xc52, 0x1e9, 0xc82),
    ],
    lit: [
      rect(0x19a, 0xcd6, 0x1af, 0xceb),
      rect(0x121, 0xcc5, 0x140, 0xcdf),
      rect(0x171, 0xcd4, 0x19a, 0xcfc),
      rect(0x1d6, 0xcd6, 0x1f4, 0xcf3),
      rect(0x1af, 0xcd6, 0x1d6, 0xcf8),
      rect(0x140, 0xccc, 0x171, 0xcfc),
    ],
  },
};
/** The marks for bridges and towers are red as they stand and yellow when lit. */
const MARKS = {
  plain: {
    upright: rect(0x100, 0xcc5, 0x103, 0xcce),
    flat: rect(0x103, 0xcc5, 0x10c, 0xcc8),
    tower: rect(0x103, 0xcc8, 0x108, 0xcce),
  },
  lit: {
    upright: rect(0x10c, 0xcc5, 0x10f, 0xcce),
    flat: rect(0x10f, 0xcc5, 0x118, 0xcc8),
    tower: rect(0x10f, 0xcc8, 0x114, 0xcce),
  },
};
/** Bridge pieces from here on span the river from left to right (FUN_0042519b). */
const FIRST_FLAT_BRIDGE = 20;

/** How a building at tile (x, y) looks on the minimap, and where (FUN_004251a9). */
export function minimapBuilding(
  b: { kind: number; style: number; x: number; y: number },
  lit: boolean
): { src: Rect; x: number; y: number } {
  const set = lit ? 'lit' : 'plain';
  if (b.kind === 0)
    return {
      src: MARKS[set][b.style < FIRST_FLAT_BRIDGE ? 'upright' : 'flat'],
      x: b.x,
      y: b.y,
    };
  if (b.kind === 1) return { src: MARKS[set].tower, x: b.x - 2, y: b.y - 1 };
  return { src: CASTLES[b.kind as 2 | 3][set][b.style], x: b.x, y: b.y };
}

/** First picture of each kind in the preview column: 3 bridges, 1 tower, 3 fortifications, 6 strongholds. */
const FIRST_PREVIEW = [0, 3, 4, 7];
const PREVIEW = 78;
/** The preview picture of a kind's numbered architecture (table 0x6f08a0 in FUN_00431fc2). */
export function previewRect(kind: number, button: number): Rect {
  const i = FIRST_PREVIEW[kind] + button;
  const [x, y] =
    i < 10 ? [0x232, 0x61b + i * PREVIEW] : [0x1e4, 0x83d + (i - 10) * PREVIEW];
  return rect(x, y, x + PREVIEW, y + PREVIEW);
}

/** A button's two pictures, as it is and under the mouse. */
interface ButtonArt {
  normal: Rect;
  hover: Rect;
}
/** The building buttons: bridge, tower, fortification, stronghold. */
export const kindButton = (kind: number): ButtonArt => {
  const y = 0x583 + kind * 38;
  return {
    normal: rect(0x234, y, 0x25a, y + 38),
    hover: rect(0x25a, y, 0x280, y + 38),
  };
};
/** The numbered architecture buttons 1 to 6. */
export const numberButton = (i: number): ButtonArt => {
  const y = 0x392 + i * 20;
  return {
    normal: rect(0x244, y, 0x262, y + 20),
    hover: rect(0x262, y, 0x280, y + 20),
  };
};
/** The mode buttons; the parchment under them shows the same word faded. */
export const MODE_BUTTON: Record<'repair' | 'upgrade' | 'build', ButtonArt> = {
  repair: {
    normal: rect(0x170, 0xc8e, 0x1a2, 0xcac),
    hover: rect(0x170, 0xcac, 0x1a2, 0xcca),
  },
  upgrade: {
    normal: rect(0x170, 0xc52, 0x1a2, 0xc70),
    hover: rect(0x170, 0xc70, 0x1a2, 0xc8e),
  },
  build: {
    normal: rect(0x22d, 0x27e, 0x25f, 0x29c),
    hover: rect(0x22d, 0x29c, 0x25f, 0x2ba),
  },
};

/**
 * The hourglass of a job under way (FUN_00434a3d), drawn at the busy mode's button slot (content x 16; y 39, 70 and 101
 * for repair, upgrade and build). The sand that has run down is the share of the weeks done, 5 rows at most:
 * trunc(5 * (counter - 1) / total weeks).
 */
export const HOURGLASS_X = 16;
export const HOURGLASS_Y = { repair: 39, upgrade: 70, build: 101 } as const;
export const HOURGLASS_FRAME = rect(0x221, 0x689, 0x232, 0x6a8);
export const hourglassSand = (done: number, total: number) =>
  Math.trunc((5 * done) / total);
/** The parts of the hourglass besides its frame, as source rects with their y offset from the frame's top. */
export function hourglassSandParts(done: number, total: number) {
  const h = hourglassSand(done, total);
  // the bottom heap is empty in the first week and the top one once the sand has run (FUN_00434a3d blits nothing then)
  return [
    { src: rect(0x210, 0x692 + h, 0x221, 0x699), y: 9 + h },
    { src: rect(0x210, 0x6a3 - h, 0x221, 0x6a3), y: 0x1a - h },
  ].filter((p) => p.src.w > 0 && p.src.h > 0);
}
