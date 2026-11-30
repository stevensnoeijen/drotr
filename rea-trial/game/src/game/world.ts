import { World } from 'miniplex';
import type { Point } from './pathfinding';

export interface UnitSpriteState { frames: number; base: [number, number][] }
export interface UnitSpriteType { type: number; size: number; offset: number; states: UnitSpriteState[] }

/** Sprite states in BATTLE.ART per unit type (FUN_00454f20 / FUN_00454a00). */
export const enum Anim { Walk = 0, Attack = 1, Die = 2 }

export interface UnitStats { hp: number; attack: number; accuracy: number; defence: number; range: number; speed: number; reload: number }
export interface Entity {
  id?: number;
  position?: Point; // pixel position (cell centre while idle)
  unit?: { type: number; side: 0 | 1; dir: number; frame: number; anim: Anim; animTime: number; moving: boolean };
  stats?: UnitStats;
  health?: { hp: number; max: number };
  cooldown?: number;
  target?: Entity; // enemy to attack
  forcedMove?: boolean; // player ordered a move: ignore enemies until arrival
  path?: Point[]; // remaining cells
  repathIn?: number;
  mind?: 'coward' | 'normal' | 'berserk'; // C / N / B buttons (help text at 0x46dbc0..)
  ordered?: boolean; // target given by the player (kept however far it runs)
  flee?: Point; // running away from this point (coward hit, or health below the stance's break point)
  attackMove?: boolean; // walk but fight anything met on the way (A)
  patrol?: [Point, Point]; // P: walk back and forth
  leaving?: boolean; // L / F: heading for the map edge to leave the field
  /** Targets this unit found no path to, with seconds left before it tries them again. */
  avoid?: { target: Entity; ttl: number }[];
  kills?: number; // enemies this unit finished off
  veteran?: boolean; // "Your soldiers can become veterans if they are good fighters": upgraded unit stats
  ram?: number; // juggernaut sent to break this enemy gate (index into the battle's gates)
  hold?: boolean; // stationed on a tower: shoots but never leaves its post
  waiting?: number; // seconds spent waiting for a cell another unit occupies
  dying?: number; // seconds of death animation left
  selected?: boolean;
  projectile?: { from: Point; to: Point; t: number; duration: number; target: Entity; damage: number; by?: Entity };
  view?: unknown; // Pixi display object, owned by the renderer
}

export const createWorld = () => new World<Entity>();

/** Direction rows 0..7 in the unit sheets. Inferred from the sprite art: row 0 faces up, then clockwise. */
export function directionFor(dx: number, dy: number, current: number): number {
  if (!dx && !dy) return current;
  const a = Math.atan2(dx, -dy); // 0 = up, clockwise
  return ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
}
