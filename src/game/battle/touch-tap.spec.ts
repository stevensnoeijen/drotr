import { describe, expect, it } from 'vitest';

import { tapIsOrder } from './touch-tap';

const p = { x: 100, y: 100 };

describe('tapIsOrder', () => {
  it('is an order on the ground or an enemy, once units are selected', () => {
    const ours = [{ x: 200, y: 100 }];
    expect(tapIsOrder(p, { selected: true, ours })).toBe(true);
    expect(tapIsOrder(p, { selected: true, ours, enemy: p })).toBe(true);
    expect(tapIsOrder(p, { selected: false, ours })).toBe(false);
    expect(tapIsOrder(p, { selected: false, ours, enemy: p })).toBe(false);
  });

  it('selects on one of our own units', () => {
    const at = (x: number) => ({ selected: true, ours: [{ x, y: 100 }] });
    expect(tapIsOrder(p, at(115))).toBe(false);
    expect(tapIsOrder(p, at(116))).toBe(true);
  });

  it('means the nearer of two units in a fight', () => {
    const ours = [
      { x: 300, y: 100 },
      { x: 110, y: 100 },
    ];
    const against = (x: number) =>
      tapIsOrder(p, { selected: true, ours, enemy: { x, y: 100 } });
    expect(against(95)).toBe(true);
    expect(against(85)).toBe(false);
  });
});
