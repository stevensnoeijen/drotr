import { rect, type Rect } from '~/engine/assets/art-library';
import type { Point } from '~/engine/grid/pathfinding';
import type { ProjectileKind } from '~/engine/units/entity';

/**
 * How shots and their effects look in the original, from the EXE's shot
 * code (FUN_00455c10) and its sprite tables. Every rectangle is in the
 * `battle` art sheet (BATTLE.ART). See docs/PROJECTILES.md.
 */

/** Battle ticks a shot flies, whatever the distance (the step at +0x104 runs 0..4). */
export const SHOT_STEPS = 4;
/**
 * Length of one battle tick, in seconds: the EXE waits 50 ms between battle
 * frames at normal game speed (DAT_00492230, FUN_0044f530), 20 a second.
 */
export const BATTLE_TICK_SECONDS = 0.05;
/** How long every shot flies, in seconds. */
export const SHOT_SECONDS = SHOT_STEPS * BATTLE_TICK_SECONDS;
/** Frames of the cannon's muzzle effect and of the impact effect, one per battle tick. */
export const EFFECT_FRAMES = 8;
/** A miss lands up to one tile off the aimed tile on each axis (FUN_0045ae40). */
export const MISS_SCATTER_CELLS = 1;
/** Height in pixels of the catapult stone's arc at mid-flight (the EXE flies it straight). */
export const STONE_ARC = 18;

/** The shot a ranged unit type fires: crossbowmen a bolt, the catapult a stone, the cannon a ball. The juggernaut's ram draws nothing. */
export function projectileKind(type: number): ProjectileKind | undefined {
  switch (type) {
    case 1:
      return 'bolt';
    case 6:
      return 'stone';
    case 7:
      return 'ball';
    default:
      return undefined;
  }
}

/** The arc a shot of `kind` flies on, in pixels: only the stone is lobbed. */
export const shotArc = (kind: ProjectileKind | undefined): number =>
  kind === 'stone' ? STONE_ARC : 0;

/** Crossbow bolt pointing in direction `dir` (0 = up, clockwise): table 0x7a1300. */
export const boltRect = (dir: number): Rect => ({
  x: 280,
  y: 3680 + 14 * (((dir % 8) + 8) % 8),
  w: 14,
  h: 14,
});

/** The catapult stone. */
export const STONE_RECT = rect(280, 3792, 287, 3800);
/** The cannonball. */
export const BALL_RECT = rect(280, 3800, 285, 3805);

/** The sprite of a shot in flight. */
export function shotRect(kind: ProjectileKind, dir: number): Rect {
  if (kind === 'bolt') return boltRect(dir);
  return kind === 'stone' ? STONE_RECT : BALL_RECT;
}

/** Cannon muzzle flash and smoke, `frame` 0..7 in the row for `facing` (bases 0x180, 0x1d40). */
export const muzzleRect = (facing: number, frame: number): Rect => ({
  x: 384 + 32 * frame,
  y: 7488 + 32 * (((facing % 8) + 8) % 8),
  w: 32,
  h: 32,
});

/**
 * Where the muzzle effect is centred for each facing, from the cannon's
 * position (the middle of its first cell). FUN_00455c10 draws the 32 px
 * effect at the cannon's cell * 20 - 6 plus this offset (screen x 0x9a, the
 * map's 0xa0 less 6, and y - 6), which centres it at the cell's middle plus
 * the offset: at the barrel's end once the cannon is drawn on its four
 * cells.
 */
const MUZZLE_OFFSETS: readonly Point[] = [
  { x: 10, y: -23 },
  { x: 35, y: -15 },
  { x: 44, y: 11 },
  { x: 35, y: 35 },
  { x: 9, y: 42 },
  { x: -14, y: 33 },
  { x: -24, y: 11 },
  { x: -16, y: -14 },
];

/** Where the centre of the muzzle effect sits relative to the cannon's position, for `facing`. */
export function muzzleOffset(facing: number): Point {
  return MUZZLE_OFFSETS[((facing % 8) + 8) % 8];
}

/** The impact effect's `frame` 0..7: a dirt burst with a smoke cloud drawn over it. */
export const impactRects = (frame: number): { dirt: Rect; smoke: Rect } => ({
  dirt: { x: 64 * frame, y: 8064, w: 64, h: 64 },
  smoke: { x: 64 * frame, y: 8000, w: 64, h: 64 },
});
