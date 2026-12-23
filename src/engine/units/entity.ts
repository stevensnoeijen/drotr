import type { Point } from '../grid/pathfinding';

/** Sprite states of a unit, in the order unit sheets store them. */
export const Anim = { Walk: 0, Attack: 1, Die: 2 } as const;
export type Anim = (typeof Anim)[keyof typeof Anim];

/** How a unit fights: wimps out early, holds its ground, or never yields. */
export type Stance = 'coward' | 'normal' | 'berserk';

/** Combat numbers of a unit. `range` is in cells (0 = melee), `reload` in seconds. */
export interface UnitStats {
  hp: number;
  attack: number;
  accuracy: number;
  defence: number;
  range: number;
  speed: number;
  reload: number;
  /** How far it looks out for enemies; what that means in cells is up to the rules' `detectCells`. */
  sight: number;
}

/** A unit's sprite state: its type, side, facing and animation. */
export interface UnitState {
  type: number;
  side: 0 | 1;
  /** Facing, 0..7 clockwise from up (see `directionFor`). */
  dir: number;
  frame: number;
  anim: Anim;
  animTime: number;
  moving: boolean;
}

/** What a shot looks like: a crossbow bolt, a catapult stone or a cannonball. */
export type ProjectileKind = 'bolt' | 'stone' | 'ball';

/**
 * A projectile in flight from `from` to the fixed point `to`; it lands when
 * `t` reaches `duration`. A hit carries its `target` and `damage`; a miss has
 * no target and lands near the aimed point without harm.
 */
export interface Projectile {
  from: Point;
  to: Point;
  t: number;
  duration: number;
  target?: UnitEntity;
  damage: number;
  by?: UnitEntity;
  /** Aimed at a structure: the damage it does to one where it lands. */
  strike?: number;
  /** How it is drawn; undefined for a shot with nothing to draw (a ram). */
  kind?: ProjectileKind;
  /** The shooter's facing when it fired, 0..7 (see `directionFor`). */
  dir: number;
}

/** The components the unit systems read and write. */
/** One leg of a route: a cell to walk to, or an enemy to attack. */
export type RouteLeg = Point & { target?: UnitEntity };

export interface UnitEntity {
  /** Pixel position (the cell centre while idle). */
  position?: Point;
  unit?: UnitState;
  stats?: UnitStats;
  health?: { hp: number; max: number };
  /** Seconds until the unit can strike again. */
  cooldown?: number;
  /** The enemy to attack. */
  target?: UnitEntity;
  /**
   * The structure to attack, by the cell aimed at (see `strikeSystem`), and
   * the seconds until it looks for a spot to do it from again. `from`: the
   * cell to stand on (its first) to attack it, while it can get there.
   * `forced`: the player insisted, so it may be one of the unit's own side.
   */
  strike?: { cell: Point; from?: Point; wait?: number; forced?: boolean };
  /** Ordered to walk: ignores enemies until it arrives (unless `attackMove`). */
  forcedMove?: boolean;
  /** Remaining cells to walk through. */
  path?: Point[];
  /** Seconds until the chase path is planned again. */
  repathIn?: number;
  /** Seconds until its next turn to look for an enemy. */
  scanIn?: number;
  mind?: Stance;
  /** The target was given by the player, so it is kept however far it runs. */
  ordered?: boolean;
  /** Running away from this point. */
  flee?: Point;
  /** Walking, but fighting anything met on the way. */
  attackMove?: boolean;
  /** Walking back and forth between two cells. */
  patrol?: [Point, Point];
  /**
   * Legs still to do after the current order, one after the other (a
   * manoeuvre route or queued orders): walk to the cell, or, with `target`,
   * attack that unit until it dies.
   */
  route?: RouteLeg[];
  /**
   * Most pixels a second it walks, below its own speed: the pace of the
   * slowest unit of the group it was ordered off with, so they keep together.
   */
  pace?: number;
  /** Targets it found no path to, with seconds left before it tries them again. */
  avoid?: { target: UnitEntity; ttl: number }[];
  /** Enemies it finished off. */
  kills?: number;
  /**
   * Holds its post: fights from where it stands and does not chase, except
   * that a shooter whose shot the terrain stops walks to its target.
   */
  hold?: boolean;
  /** Seconds before a unit that found no way on looks for one again. */
  waiting?: number;
  /** Its last step was held up by something in the way, and it has no new path yet. */
  held?: boolean;
  /** On its way but without a way on, waiting for room: free to look for enemies. */
  stuck?: boolean;
  /** Frames it has waited for room on end; back to none once it takes a step. */
  waitedForRoom?: number;
  /**
   * The cell it stepped aside from to let a friend past: it walks back to it
   * unless another unit has stopped there.
   */
  stepBack?: Point;
  /** The friend it stepped aside for, while it is not back. */
  makingWayFor?: UnitEntity;
  /** Seconds of the death animation left; negative while the corpse lingers. */
  dying?: number;
  selected?: boolean;
  projectile?: Projectile;
  /** The display object of the unit, owned by the renderer. */
  view?: unknown;
}

/** Whether a unit is still in the fight. */
export const alive = (e: UnitEntity): boolean =>
  !!e.health && e.health.hp > 0 && e.dying === undefined;

/**
 * Facing for a movement of (dx, dy): 8 directions, 0 = up, then clockwise.
 * Keeps `current` when there is no movement.
 */
export function directionFor(dx: number, dy: number, current: number): number {
  if (!dx && !dy) return current;
  const a = Math.atan2(dx, -dy); // 0 = up, clockwise
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}
