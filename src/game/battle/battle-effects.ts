import type { Texture } from 'pixi.js';

import type { Rect } from '~/engine/assets/art-library';
import { shotPosition } from '~/engine/render/overlays';
import type { SpritePool } from '~/engine/render/sprite-pool';
import type { Projectile } from '~/engine/units/entity';
import type { UnitEvent } from '~/engine/units/systems';

import {
  BATTLE_TICK_SECONDS,
  EFFECT_FRAMES,
  impactRects,
  muzzleOffset,
  muzzleRect,
  shotArc,
  shotRect,
} from './projectiles';

/**
 * A short effect playing on the battle map: the cannon's muzzle flash and
 * smoke, or the dirt and smoke of an impact. `age` is in battle seconds.
 */
export interface Effect {
  kind: 'muzzle' | 'impact';
  x: number;
  y: number;
  /** The cannon's facing, for a muzzle effect. */
  dir: number;
  age: number;
}

/**
 * The effects a combat event starts: a cannon firing plays its muzzle
 * effect where it stands; a stone or a ball landing, and a catapult or a
 * cannon being destroyed (FUN_0045b4d0), play the impact there.
 */
export function effectsFor(ev: UnitEvent): Effect[] {
  const at = { x: ev.x, y: ev.y, dir: ev.dir ?? 0, age: 0 };
  if (ev.kind === 'fire' && ev.type === 7) return [{ kind: 'muzzle', ...at }];
  if (ev.kind === 'land' && (ev.shot === 'stone' || ev.shot === 'ball')) {
    return [{ kind: 'impact', ...at }];
  }
  if (ev.kind === 'death' && (ev.type === 6 || ev.type === 7)) {
    return [{ kind: 'impact', ...at }];
  }
  return [];
}

/** The frame an effect shows: one per battle tick. */
export const effectFrame = (e: Effect): number =>
  Math.floor(e.age / BATTLE_TICK_SECONDS);

/** The effects playing in a battle. */
export interface Effects {
  /** Ages the effects by `dt` battle seconds, drops finished ones, then starts those of `events`. */
  step(dt: number, events: Iterable<UnitEvent>): void;
  readonly list: readonly Effect[];
}

export function createEffects(): Effects {
  let list: Effect[] = [];
  return {
    step(dt, events) {
      for (const e of list) e.age += dt;
      list = list.filter((e) => effectFrame(e) < EFFECT_FRAMES);
      for (const ev of events) list.push(...effectsFor(ev));
    },
    get list() {
      return list;
    },
  };
}

/** A sprite to draw: an art rectangle centred on a world point. */
export interface ShotSprite {
  rect: Rect;
  x: number;
  y: number;
}

/**
 * The sprites of the shots in flight and the effects playing, in drawing
 * order: impacts (dirt, then smoke over it), muzzle effects, then the shots.
 * A shot with no kind (a ram) draws nothing.
 */
export function* shotSprites(
  projectiles: Iterable<Projectile>,
  effects: Iterable<Effect>
): Iterable<ShotSprite> {
  const muzzles: ShotSprite[] = [];
  for (const e of effects) {
    const frame = effectFrame(e);
    if (e.kind === 'impact') {
      const r = impactRects(frame);
      yield { rect: r.dirt, x: e.x, y: e.y };
      yield { rect: r.smoke, x: e.x, y: e.y };
    } else {
      const o = muzzleOffset(e.dir);
      muzzles.push({
        rect: muzzleRect(e.dir, frame),
        x: e.x + o.x,
        y: e.y + o.y,
      });
    }
  }
  yield* muzzles;
  for (const p of projectiles) {
    if (!p.kind) continue;
    const at = shotPosition(p, shotArc(p.kind));
    yield { rect: shotRect(p.kind, p.dir), x: at.x, y: at.y };
  }
}

/** Draws the shots and effects into `pool`, as one frame. */
export function drawShotSprites(
  pool: SpritePool,
  sprites: Iterable<ShotSprite>,
  texture: (r: Rect) => Texture
): void {
  pool.begin();
  for (const s of sprites) pool.draw(texture(s.rect), s.x, s.y);
  pool.end();
}
