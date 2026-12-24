import type { Point } from '../grid/pathfinding';
import type { ProjectileKind, Stance, UnitEntity } from './entity';

/** What the ground under a cell does for the units on it. */
export interface Terrain {
  /** A raised spot (tower top, wall walk) that lets shooters reach further. */
  elevated(cx: number, cy: number): boolean;
  /** A wall that blocks a clear line of fire. */
  wall(cx: number, cy: number): boolean;
  /**
   * A cell a shot cannot pass at all: a shooter whose line of fire crosses
   * one does not fire, but walks to its target (see `shotBlocked`). Absent
   * means no cell does.
   */
  stopsShot?(cx: number, cy: number): boolean;
}

/** Flat, open ground: nothing raised, nothing in the way. */
export const OPEN_TERRAIN: Terrain = {
  elevated: () => false,
  wall: () => false,
};

/** How a stance behaves in a fight. */
export interface StanceRules {
  /**
   * How far an enemy it picked itself may run before it lets go, as a
   * multiple of its detection range (Infinity: it never lets go).
   */
  leashFactor: number;
  /** Health share below which a hit unit breaks and runs (0: never). */
  breakPoint: number;
  /** Whether a hit while not under orders sends it running rather than at the attacker. */
  fleesWhenHit: boolean;
}

/** How a unit type's attack animation plays, where it differs from the others'. */
export interface AttackAnimation {
  fps: number;
  /**
   * Whether it stays on its last frame while the unit keeps attacking
   * (standing, with a living target or a structure to attack) rather than
   * going back to standing. It stops the moment the unit walks or has
   * nothing left to attack, also halfway through.
   */
  hold: boolean;
}

/** Durations and frame rates of the unit animations. */
export interface AnimationRules {
  walkFps: number;
  attackFps: number;
  /** The attack animation of a unit type that plays its own way, or undefined for `attackFps`. */
  attackOf?(type: number): AttackAnimation | undefined;
  /** Length of the death animation, in seconds. */
  dieSeconds: number;
  /**
   * How long a corpse lies after its death animation, in seconds.
   * `Infinity` keeps it until the battle ends.
   */
  corpseSeconds: number;
}

/**
 * The game-specific numbers and formulas the unit systems run on. The engine
 * has no defaults of its own: a game passes these in.
 */
export interface UnitRules {
  /** Size of a cell in pixels. */
  cellPx: number;
  /** Cells per side of the (square) map grid. */
  gridSize: number;
  /** Reach of a melee unit, in pixels. */
  meleeReach: number;
  /**
   * How far an idle unit spots an enemy to attack, in cells along either
   * axis (see `cellDistance`). 0 for a unit that never picks a target itself.
   */
  detectCells(e: UnitEntity): number;
  /**
   * Whether the attacker's weapon can be used on the defender at all. A unit
   * never picks, or turns on, an enemy it cannot attack.
   */
  canAttack(attacker: UnitEntity, defender: UnitEntity): boolean;
  /**
   * An idle unit looks for an enemy once every `scanFrames` frames of
   * `frameSeconds` game seconds; the units take turns, one frame apart.
   */
  scanFrames: number;
  frameSeconds: number;
  /**
   * A unit that skips the periodic scan and instead looks every frame, but
   * only at the cells right next to it, and fights such a target in melee
   * whatever its weapon (unless the player ordered the attack). Optional: no
   * unit does by default.
   */
  adjacentOnly?(e: UnitEntity): boolean;
  /**
   * Whether a walking unit that is held up, and whose goal is taken or not
   * open ground, waits for room instead of heading for another goal now.
   * `room`: how many of the cells around the unit hold no other unit. The
   * other goal is the free cell fewest steps from the old one, walking from
   * it, so it is in the same space and not behind a wall. With this rule a
   * unit that waits, or whose way is shut by other units, keeps its order
   * and tries again later (`retryFrames`); without it a unit never waits for
   * room, and one without a path drops its order.
   */
  waitForRoom?(e: UnitEntity, goal: Point, room: number): boolean;
  /**
   * Cells no unit ends its walk on or stands idle on, such as gateways: a
   * walker that would settle on one waits on or settles on a free cell off
   * it, nearest its goal, and an idle unit on one walks to the nearest free
   * cell off it. None without it.
   */
  keepClear?(x: number, y: number): boolean;
  /**
   * Frames before a unit without a way on looks for one again: one that is
   * boxed in or waits for room (cheap to check), and one that searched and
   * found every way shut by other units (a full search each time).
   */
  retryFrames: { boxedIn: number; shut: number };
  /** A* node budget for chasing a target (a full grid is `gridSize²`). */
  chaseNodes: number;
  /**
   * Cells added to the unit's reach while it stands on elevated ground and
   * its target does not (0 for a unit that gets no such bonus).
   */
  elevatedReachBonus(e: UnitEntity): number;
  /** Hit-chance factor for a shooter on low ground whose line of fire crosses a wall. */
  coverAccuracyFactor: number;
  /**
   * Factor on a shooter's hit chance before cover, from the shooter, the
   * distance to its target and its firing reach (both in pixels). Absent
   * means 1.
   */
  shotAccuracyFactor?(e: UnitEntity, distance: number, reach: number): number;
  /** Hit chance (percent) for a unit whose accuracy stat is 0. */
  defaultAccuracy: number;
  stances: Record<Stance, StanceRules>;
  /** Cells per side a unit of `type` covers (1 = one cell, 2 = a 2x2 block). */
  footprint(type: number): number;
  /** Walking speed in pixels per second. */
  walkSpeed(e: UnitEntity): number;
  /**
   * Damage of one hit; `rand` (0..1) is the combat's random source, for rules
   * that roll. `melee` forces a melee blow from a unit that normally shoots.
   */
  damage(
    attacker: UnitEntity,
    defender: UnitEntity,
    rand: () => number,
    melee?: boolean
  ): number;
  /** Whether a unit takes no damage at all: a hit on it changes nothing, not even how it reacts. */
  invulnerable?(e: UnitEntity): boolean;
  /** How long every shot flies, whatever the distance, in seconds. */
  flightSeconds: number;
  /** How a ranged unit of `type`'s shots look, or undefined for none drawn. */
  projectileKind(type: number): ProjectileKind | undefined;
  /** Whether a unit's weapon goes off in its own hands this time: it dies instead of attacking. */
  misfires(e: UnitEntity, rand: () => number): boolean;
  /** A miss lands up to this many cells off the aimed point on each axis. */
  missScatterCells: number;
  /** How far a fleeing unit runs, in cells. */
  fleeCells: number;
  animation: AnimationRules;
  terrain: Terrain;
}

/** The cell a pixel position lies in. */
export const cellOf = (rules: UnitRules, p: Point): Point => ({
  x: Math.floor(p.x / rules.cellPx),
  y: Math.floor(p.y / rules.cellPx),
});

/** Pixel centre of a cell. */
export const cellCentre = (rules: UnitRules, c: Point): Point => ({
  x: c.x * rules.cellPx + rules.cellPx / 2,
  y: c.y * rules.cellPx + rules.cellPx / 2,
});

/** The cells a unit standing on cell `c` covers. */
export function footprintCells(
  rules: UnitRules,
  e: UnitEntity,
  c: Point
): Point[] {
  const n = e.unit ? rules.footprint(e.unit.type) : 1;
  const cells: Point[] = [];
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) cells.push({ x: c.x + dx, y: c.y + dy });
  }
  return cells;
}

/**
 * The middle of the cells a unit covers, in pixels: its position for a
 * one-cell unit, the corner its four cells share for a 2x2 one. Sprites are
 * centred there.
 */
export function footprintCentre(rules: UnitRules, e: UnitEntity): Point {
  const n = e.unit ? rules.footprint(e.unit.type) : 1;
  const half = ((n - 1) * rules.cellPx) / 2;
  return { x: e.position!.x + half, y: e.position!.y + half };
}

/** Distance in cells between two pixel positions, along the longer axis (Chebyshev). */
export const cellDistance = (rules: UnitRules, a: Point, b: Point): number => {
  const ca = cellOf(rules, a);
  const cb = cellOf(rules, b);
  return Math.max(Math.abs(ca.x - cb.x), Math.abs(ca.y - cb.y));
};

/** The unit's stance; normal unless set. */
export const stanceOf = (e: UnitEntity): Stance => e.mind ?? 'normal';

/** Whether the unit stands on elevated ground. */
export const isElevated = (e: UnitEntity, rules: UnitRules): boolean => {
  const c = cellOf(rules, e.position!);
  return rules.terrain.elevated(c.x, c.y);
};

/**
 * Whether the unit fights in melee: its weapon is one, or the rules keep it
 * to the cells next to it and the player gave it no target to shoot at.
 */
export const fightsInMelee = (e: UnitEntity, rules: UnitRules): boolean =>
  !e.stats!.range || (!e.ordered && !!rules.adjacentOnly?.(e));

/** How far the unit's weapon reaches against `target`, in pixels. */
export const reach = (
  e: UnitEntity,
  rules: UnitRules,
  target: UnitEntity
): number => {
  if (fightsInMelee(e, rules)) return rules.meleeReach;
  const bonus =
    isElevated(e, rules) && !isElevated(target, rules)
      ? rules.elevatedReachBonus(e)
      : 0;
  return (e.stats!.range + bonus) * rules.cellPx;
};

/** How far an enemy the unit picked itself may get before it lets go, in cells (see `cellDistance`). */
export const leash = (e: UnitEntity, rules: UnitRules): number =>
  rules.detectCells(e) * rules.stances[stanceOf(e)].leashFactor;

/** Health share below which the unit breaks and runs when hit. */
export const breakPoint = (e: UnitEntity, rules: UnitRules): number =>
  rules.stances[stanceOf(e)].breakPoint;

/**
 * Whether the straight cell line from `a` to `b` (pixel positions) crosses a
 * cell that passes `test`. Both axes step towards the target at once, so the
 * line runs diagonally first; it starts with `a`'s own cell and stops short
 * of `b`'s.
 */
export function lineCrosses(
  a: Point,
  b: Point,
  rules: UnitRules,
  test: (cx: number, cy: number) => boolean
): boolean {
  let { x, y } = cellOf(rules, a);
  const t = cellOf(rules, b);
  while (x !== t.x || y !== t.y) {
    if (test(x, y)) return true;
    x += Math.sign(t.x - x);
    y += Math.sign(t.y - y);
  }
  return false;
}

/** Whether the cell line from `a` to `b` crosses a wall cell (see `lineCrosses`). */
export const wallBetween = (a: Point, b: Point, rules: UnitRules): boolean =>
  lineCrosses(a, b, rules, (x, y) => rules.terrain.wall(x, y));

/**
 * Whether a shooter's shot at `target` is stopped on the way: the cell line
 * from its cell to the target's crosses a cell the terrain says stops shots.
 * Always false for a unit that fights `target` in melee.
 */
export function shotBlocked(
  e: UnitEntity,
  rules: UnitRules,
  target: UnitEntity
): boolean {
  const { terrain } = rules;
  if (!terrain.stopsShot || fightsInMelee(e, rules)) return false;
  return lineCrosses(
    e.position!,
    target.position!,
    rules,
    terrain.stopsShot.bind(terrain)
  );
}
