import type { Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';

import { CELL_GRID, CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';

const cellOf = (e: BattleEntity): Point => ({
  x: Math.floor(e.position!.x / CELL_PX),
  y: Math.floor(e.position!.y / CELL_PX),
});
const roll = (n: number, random: () => number) => Math.floor(random() * n);

/**
 * Where a unit ordered to flee runs (FUN_0045c400): away from the enemies
 * within 2 * sight + 2 cells, the further the more of them there are. It
 * stays on the field. The two axes roll their distance apart, so it doesn't
 * run quite straight. Undefined with no enemy around: it stays put.
 */
export function fleeGoal(
  u: BattleEntity,
  enemies: Iterable<BattleEntity>,
  random: () => number = Math.random
): Point | undefined {
  const at = cellOf(u);
  const reach = 2 * u.stats!.sight + 2;
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (const e of enemies) {
    const c = cellOf(e);
    const dx = c.x - at.x;
    const dy = c.y - at.y;
    if (dx < -reach || dx >= reach || dy < -reach || dy >= reach) continue;
    n++;
    sx += dx;
    sy += dy;
  }
  const sum = Math.abs(sx) + Math.abs(sy);
  if (!sum) return undefined;
  const distance = () =>
    n < 5
      ? 2 + roll(10, random)
      : n < 10
        ? 5 + roll(15, random)
        : 10 + roll(20, random);
  const away = (from: number, s: number) =>
    Math.max(
      0,
      Math.min(CELL_GRID - 1, from - Math.trunc((distance() * s) / sum))
    );
  return { x: away(at.x, sx), y: away(at.y, sy) };
}

/**
 * The price of leaving a battle (FUN_004544a0): our units that don't make it
 * out. Each one's chance to fall is its distance to the cell the attackers
 * came in by (over 512 cells), and a half more while it fights, times the
 * enemy's share of all units left.
 */
export function leaveLosses(
  units: Iterable<BattleEntity>,
  entry: Point,
  random: () => number = Math.random
): BattleEntity[] {
  const living = [...units].filter(alive);
  const ours = living.filter((u) => u.unit!.side === 0);
  const share = (living.length - ours.length) / Math.max(1, living.length);
  return ours.filter((u) => {
    const c = cellOf(u);
    const far = Math.max(Math.abs(c.x - entry.x), Math.abs(c.y - entry.y)) || 1;
    const chance = ((u.target ? 0.5 : 0) + far / 512) * share * 100;
    return roll(100, random) < chance;
  });
}
