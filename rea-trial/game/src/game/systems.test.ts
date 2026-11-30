import { describe, expect, it } from 'vitest';
import { createWorld, directionFor, type Entity } from './world';
import { animationSystem, combatSystem, damageOf, movementSystem, sideCount, targetingSystem } from './systems';

const open = () => true;
const unit = (side: 0 | 1, x: number, y: number, over: Partial<Entity['stats']> = {}): Entity => ({
  position: { x, y }, unit: { type: 0, side, dir: 0, frame: 0, anim: 0, animTime: 0, moving: false },
  stats: { hp: 20, attack: 5, accuracy: 100, defence: 2, range: 0, speed: 5, reload: 1, ...over }, health: { hp: 20, max: 20 },
});

describe('battle systems', () => {
  it('never walks through blocked cells when chasing', () => {
    const wall = (x: number, y: number) => !(x === 3 && y < 20);
    const w = createWorld(); const a = w.add(unit(0, 1 * 20 + 10, 2 * 20 + 10)); a.target = w.add(unit(1, 6 * 20 + 10, 2 * 20 + 10));
    for (let i = 0; i < 400; i++) { movementSystem(w, 0.05, wall); expect(wall(Math.floor(a.position!.x / 20), Math.floor(a.position!.y / 20))).toBe(true); }
  });
  it('never puts two units in the same cell', () => {
    const w = createWorld(); const open2 = () => true;
    const a = w.add({ ...unit(0, 10, 10), path: [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 0 }] });
    const b = w.add({ ...unit(0, 70, 10), path: [{ x: 2, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 0 }] });
    for (let i = 0; i < 200; i++) { movementSystem(w, 0.03, open2);
      expect([Math.floor(a.position!.x / 20), Math.floor(a.position!.y / 20)]).not.toEqual([Math.floor(b.position!.x / 20), Math.floor(b.position!.y / 20)]); }
  });
  it('walks along a path and faces the travel direction', () => {
    const w = createWorld(); const e = w.add({ ...unit(0, 10, 10), path: [{ x: 1, y: 0 }] });
    movementSystem(w, 0.1, open);
    expect(e.position!.x).toBeGreaterThan(10); expect(e.unit!.dir).toBe(2);
  });
  it('maps vectors to 8 directions clockwise from up', () => {
    expect(directionFor(0, -1, 5)).toBe(0); expect(directionFor(1, 1, 0)).toBe(3); expect(directionFor(-1, 0, 0)).toBe(6); expect(directionFor(0, 0, 5)).toBe(5);
  });
  it('both sides only engage enemies within sight', () => {
    const w = createWorld();
    const p = w.add(unit(0, 10, 10)); const far = w.add(unit(1, 2000, 2000)); const near = w.add(unit(1, 60, 10));
    targetingSystem(w);
    expect(p.target).toBe(near); expect(near.target).toBe(p); expect(far.target).toBeUndefined();
    const w2 = createWorld(); const lone = w2.add(unit(0, 10, 10)); w2.add(unit(1, 3000, 10)); targetingSystem(w2);
    expect(lone.target).toBeUndefined();
  });
  it('melee hits deal attack x1.5 + 1 minus half defence, and kills start the death animation', () => {
    const w = createWorld(); const a = w.add(unit(0, 10, 10, { attack: 30 })); const b = w.add(unit(1, 20, 10));
    expect(damageOf(a, b)).toBe(45);
    targetingSystem(w); combatSystem(w, 0.016, () => 0);
    expect(b.dying).toBeDefined(); expect(sideCount(w, 1)).toBe(0);
    let removed = 0; for (let i = 0; i < 200; i++) animationSystem(w, 0.016, new Map(), () => removed++);
    expect(removed).toBe(1); expect(w.entities).not.toContain(b);
  });
  it('ranged units fire projectiles that land after flight time', () => {
    const w = createWorld(); w.add(unit(0, 10, 10, { range: 8, accuracy: 100 })); const b = w.add(unit(1, 110, 10));
    targetingSystem(w); combatSystem(w, 0.016, () => 0);
    expect([...w.with('projectile')]).toHaveLength(1); expect(b.health!.hp).toBe(20);
    for (let i = 0; i < 30; i++) combatSystem(w, 0.016, () => 0.99);
    expect(b.health!.hp).toBeLessThan(20); expect([...w.with('projectile')]).toHaveLength(0);
  });
});
