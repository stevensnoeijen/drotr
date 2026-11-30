import { describe, expect, it } from 'vitest';

import { createSystemLoop, createWorld, frameSeconds } from './world';

interface Thing {
  name?: string;
  age?: number;
}

describe('world', () => {
  it('creates an empty world that can be queried', () => {
    const world = createWorld<Thing>();
    world.add({ name: 'a', age: 1 });
    world.add({ name: 'b' });
    expect([...world.with('age')].map((e) => e.name)).toEqual(['a']);
  });
});

describe('frameSeconds', () => {
  it('converts milliseconds and scales by the game speed', () => {
    expect(frameSeconds(50)).toBeCloseTo(0.05);
    expect(frameSeconds(50, 2)).toBeCloseTo(0.1);
  });

  it('caps a long frame so units do not jump', () => {
    expect(frameSeconds(5000)).toBeCloseTo(0.1);
    expect(frameSeconds(5000, 0.5, 0.2)).toBeCloseTo(0.1);
  });

  it('never runs time backwards', () => {
    expect(frameSeconds(-16)).toBe(0);
  });
});

describe('createSystemLoop', () => {
  it('runs the systems in order with the same step and reports it', () => {
    const world = createWorld<Thing>();
    const seen: [string, number][] = [];
    const loop = createSystemLoop(world, [
      (w, dt) => seen.push(['first', dt]),
      (w, dt) => {
        expect(w).toBe(world);
        seen.push(['second', dt]);
      },
    ]);
    const dt = loop.step(20, 1.5);
    expect(dt).toBeCloseTo(0.03);
    expect(seen).toEqual([
      ['first', dt],
      ['second', dt],
    ]);
  });

  it('ages entities by game time', () => {
    const world = createWorld<Thing>();
    const e = world.add({ age: 0 });
    const loop = createSystemLoop(world, [
      (w, dt) => {
        for (const t of w.with('age')) t.age += dt;
      },
    ]);
    for (let i = 0; i < 10; i++) loop.step(1000);
    expect(e.age).toBeCloseTo(1);
  });
});
