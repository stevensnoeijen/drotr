import { describe, expect, it } from 'vitest';
import { createWorld, type Entity } from './world';
import { combatSystem, damageOf, movementSystem, SIGHT, targetingSystem } from './systems';

const unit = (side: 0 | 1, x: number, y: number, mind?: Entity['mind']): Entity => ({
  position: { x, y }, mind, unit: { type: 0, side, dir: 0, frame: 0, anim: 0, animTime: 0, moving: false },
  stats: { hp: 20, attack: 5, accuracy: 100, defence: 2, range: 0, speed: 5, reload: 1 }, health: { hp: 20, max: 20 },
});
const open = () => true;

describe('stances', () => {
  it('normal units walk up to an enemy that comes within sight and attack it', () => {
    const w = createWorld(); const a = w.add(unit(0, 10, 10)); const foe = w.add(unit(1, 10 + SIGHT - 20, 10));
    targetingSystem(w); expect(a.target).toBe(foe);
    for (let i = 0; i < 200; i++) { targetingSystem(w); movementSystem(w, 0.05, open); }
    expect(Math.hypot(a.position!.x - foe.position!.x, a.position!.y - foe.position!.y)).toBeLessThan(40);
  });
  it('berserkers engage from further away; cowards do not go looking for a fight', () => {
    const w = createWorld(); const b = w.add(unit(0, 10, 10, 'berserk')); const c = w.add(unit(0, 10, 400, 'coward'));
    w.add(unit(1, 10 + SIGHT * 1.3, 10)); w.add(unit(1, 10 + 60, 400));
    targetingSystem(w); expect(b.target).toBeDefined(); expect(c.target).toBeUndefined();
  });
  it('a coward runs from the first hit, a normal unit turns on its attacker', () => {
    const w = createWorld(); const foe = w.add(unit(1, 30, 10)); const c = w.add(unit(0, 10, 10, 'coward')); foe.target = c;
    combatSystem(w, 0.1, () => 0); expect(c.flee).toBeDefined(); expect(c.target).toBeUndefined();
    const w2 = createWorld(); const foe2 = w2.add(unit(1, 30, 10)); const n = w2.add(unit(0, 10, 10)); foe2.target = n;
    combatSystem(w2, 0.1, () => 0); expect(n.target).toBe(foe2); expect(n.flee).toBeUndefined();
  });
  it('berserkers deal more damage and take more', () => {
    const n = unit(0, 0, 0), b = unit(0, 0, 0, 'berserk'), foe = unit(1, 0, 0);
    expect(damageOf(b, foe)).toBeGreaterThan(damageOf(n, foe)); expect(damageOf(foe, b)).toBeGreaterThan(damageOf(foe, n));
  });
});
