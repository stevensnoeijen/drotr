import { describe, expect, it } from 'vitest';

import { combatSound } from './battle-sounds';
import {
  BALL_RECT,
  boltRect,
  impactRects,
  muzzleOffset,
  muzzleRect,
  projectileKind,
  SHOT_SECONDS,
  shotArc,
  shotRect,
  STONE_RECT,
} from './projectiles';

describe('projectiles', () => {
  it('picks the shot from the unit type', () => {
    expect(projectileKind(1)).toBe('bolt');
    expect(projectileKind(6)).toBe('stone');
    expect(projectileKind(7)).toBe('ball');
    // The juggernaut's ram and the melee units draw nothing.
    for (const t of [0, 3, 5]) expect(projectileKind(t)).toBeUndefined();
  });

  it('flies every shot four ticks', () => {
    expect(SHOT_SECONDS).toBeCloseTo(0.2);
  });

  it('lobs only the stone', () => {
    expect(shotArc('stone')).toBeGreaterThan(0);
    expect(shotArc('bolt')).toBe(0);
    expect(shotArc('ball')).toBe(0);
  });

  it('picks the bolt frame from the direction', () => {
    expect(boltRect(0)).toEqual({ x: 280, y: 3680, w: 14, h: 14 });
    expect(boltRect(7)).toEqual({ x: 280, y: 3778, w: 14, h: 14 });
    expect(boltRect(8)).toEqual(boltRect(0));
    expect(shotRect('bolt', 2)).toEqual(boltRect(2));
  });

  it('uses fixed sprites for the stone and the ball', () => {
    expect(STONE_RECT).toEqual({ x: 280, y: 3792, w: 7, h: 8 });
    expect(BALL_RECT).toEqual({ x: 280, y: 3800, w: 5, h: 5 });
    expect(shotRect('stone', 5)).toBe(STONE_RECT);
    expect(shotRect('ball', 5)).toBe(BALL_RECT);
  });

  it('picks the muzzle frame from the facing and frame', () => {
    expect(muzzleRect(0, 0)).toEqual({ x: 384, y: 7488, w: 32, h: 32 });
    expect(muzzleRect(3, 7)).toEqual({ x: 608, y: 7584, w: 32, h: 32 });
  });

  it('puts the muzzle effect where the EXE does, ahead of the cannon for each facing', () => {
    expect(muzzleOffset(0)).toEqual({ x: 10, y: -23 });
    expect(muzzleOffset(10)).toEqual(muzzleOffset(2));
    // From the middle of the cannon's 2x2 cells, 10 px right of and below
    // its position, where its sprite is centred.
    const ahead = (f: number) => {
      const o = muzzleOffset(f);
      return { x: o.x - 10, y: o.y - 10 };
    };
    expect(ahead(0)).toEqual({ x: 0, y: -33 });
    expect(ahead(2)).toEqual({ x: 34, y: 1 });
    expect(ahead(4)).toEqual({ x: -1, y: 32 });
    expect(ahead(6)).toEqual({ x: -34, y: 1 });
  });

  it('draws the impact as dirt with smoke from the same frame', () => {
    expect(impactRects(0)).toEqual({
      dirt: { x: 0, y: 8064, w: 64, h: 64 },
      smoke: { x: 0, y: 8000, w: 64, h: 64 },
    });
    expect(impactRects(7).dirt.x).toBe(448);
  });

  it('plays no sound when a shot lands', () => {
    expect(
      combatSound({ kind: 'land', type: 7, x: 0, y: 0, shot: 'ball' })
    ).toBeUndefined();
  });
});
