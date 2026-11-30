import { afterEach, describe, expect, it } from 'vitest';
import { CELL_PX } from '../formats/map';
import { Anim, type Entity } from './world';
import { reach, setTerrain, TOWER_REACH_BONUS, wallBetween } from './systems';

const unit = (cx: number, cy: number, range: number): Entity => ({ position: { x: cx * CELL_PX + 10, y: cy * CELL_PX + 10 },
  unit: { type: 1, side: 0, dir: 0, frame: 0, anim: Anim.Walk, animTime: 0, moving: false }, stats: { hp: 10, attack: 3, accuracy: 80, defence: 1, range, speed: 2, reload: 2 }, health: { hp: 10, max: 10 } });

describe('towers and walls (FUN_00456df0 / FUN_0045a520)', () => {
  afterEach(() => setTerrain({ elevated: () => false, wall: () => false }));
  it('gives a shooter standing in a building 4 more cells of reach, not a swordsman', () => {
    setTerrain({ elevated: (x) => x === 5, wall: () => false });
    expect(reach(unit(5, 5, 8))).toBe((8 + TOWER_REACH_BONUS) * CELL_PX);
    expect(reach(unit(6, 5, 8))).toBe(8 * CELL_PX);
    expect(reach(unit(5, 5, 0))).toBe(reach(unit(6, 5, 0)));
  });
  it('finds a wall on the line of fire', () => {
    setTerrain({ elevated: () => false, wall: (x, y) => x === 10 && y === 10 });
    expect(wallBetween({ x: 5 * CELL_PX, y: 5 * CELL_PX }, { x: 15 * CELL_PX, y: 15 * CELL_PX })).toBe(true);
    expect(wallBetween({ x: 5 * CELL_PX, y: 6 * CELL_PX }, { x: 15 * CELL_PX, y: 6 * CELL_PX })).toBe(false);
  });
});
