import { describe, expect, it } from 'vitest';

import type { Projectile } from '~/engine/units/entity';
import type { UnitEvent } from '~/engine/units/systems';

import { createEffects, effectsFor, shotSprites } from './battle-effects';
import {
  BALL_RECT,
  BATTLE_TICK_SECONDS,
  boltRect,
  impactRects,
  muzzleRect,
  STONE_ARC,
  STONE_RECT,
} from './projectiles';

const ev = (e: Partial<UnitEvent>): UnitEvent => ({
  kind: 'fire',
  type: 1,
  x: 100,
  y: 200,
  ...e,
});

const shot = (p: Partial<Projectile>): Projectile => ({
  from: { x: 0, y: 100 },
  to: { x: 100, y: 100 },
  t: 0.5,
  duration: 1,
  damage: 0,
  dir: 2,
  ...p,
});

describe('battle effects', () => {
  it('plays the muzzle effect only when a cannon fires', () => {
    expect(effectsFor(ev({ type: 7, dir: 3 }))).toEqual([
      { kind: 'muzzle', x: 100, y: 200, dir: 3, age: 0 },
    ]);
    expect(effectsFor(ev({ type: 6 }))).toEqual([]);
    expect(effectsFor(ev({ type: 1 }))).toEqual([]);
  });

  it('plays the impact where a stone or a ball lands, not a bolt', () => {
    expect(effectsFor(ev({ kind: 'land', shot: 'stone' }))).toMatchObject([
      { kind: 'impact', x: 100, y: 200 },
    ]);
    expect(effectsFor(ev({ kind: 'land', shot: 'ball' }))).toHaveLength(1);
    expect(effectsFor(ev({ kind: 'land', shot: 'bolt' }))).toEqual([]);
    expect(effectsFor(ev({ kind: 'land' }))).toEqual([]);
  });

  it('plays the impact where a catapult or a cannon is destroyed', () => {
    expect(effectsFor(ev({ kind: 'death', type: 6 }))).toHaveLength(1);
    expect(effectsFor(ev({ kind: 'death', type: 7 }))).toHaveLength(1);
    expect(effectsFor(ev({ kind: 'death', type: 1 }))).toEqual([]);
    expect(effectsFor(ev({ kind: 'melee', type: 7 }))).toEqual([]);
  });

  it('runs an effect one frame per battle tick for eight frames', () => {
    const fx = createEffects();
    fx.step(0.016, [ev({ kind: 'death', type: 7 })]);
    const [e] = fx.list;
    expect(e.age).toBe(0);
    const frames = () =>
      [...shotSprites([], fx.list)].map((s) => s.rect.x / 64);
    expect(frames()).toEqual([0, 0]);
    fx.step(BATTLE_TICK_SECONDS * 3, []);
    expect(frames()).toEqual([3, 3]);
    fx.step(BATTLE_TICK_SECONDS * 4.5, []);
    expect(frames()).toEqual([7, 7]);
    fx.step(BATTLE_TICK_SECONDS, []);
    expect(fx.list).toHaveLength(0);
  });

  it('draws impacts (dirt under smoke), then muzzles, then shots', () => {
    const sprites = [
      ...shotSprites(
        [shot({ kind: 'bolt', dir: 2 }), shot({ kind: undefined })],
        [
          { kind: 'muzzle', x: 100, y: 100, dir: 2, age: 0 },
          { kind: 'impact', x: 50, y: 60, dir: 0, age: 0 },
        ]
      ),
    ];
    expect(sprites.map((s) => s.rect)).toEqual([
      impactRects(0).dirt,
      impactRects(0).smoke,
      muzzleRect(2, 0),
      boltRect(2),
    ]);
    expect(sprites[0]).toMatchObject({ x: 50, y: 60 });
    expect(sprites[2]).toMatchObject({ x: 134, y: 101 });
  });

  it('flies bolts and balls straight and lobs stones on an arc', () => {
    const [bolt, ball, stone] = [
      ...shotSprites(
        [
          shot({ kind: 'bolt' }),
          shot({ kind: 'ball' }),
          shot({ kind: 'stone' }),
        ],
        []
      ),
    ];
    expect(bolt).toMatchObject({ x: 50, y: 100 });
    expect(ball).toMatchObject({ rect: BALL_RECT, x: 50, y: 100 });
    expect(stone).toMatchObject({
      rect: STONE_RECT,
      x: 50,
      y: 100 - STONE_ARC,
    });
  });
});
