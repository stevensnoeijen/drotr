import { KINDS, type GameData, type Kind } from '../data/gamedata';
import { ARMAMENT_NEEDED } from './levels';
import { countyIncome, type GameState, type Resources } from './state';

/** The chronicle lines of the week that just ended, as one more message for the Accounts scroll. */
export const withAccounts = (g: GameState): GameState => {
  const at = g.log.map((l) => l.startsWith('— Week')).lastIndexOf(true);
  const lines = at >= 0 ? g.log.slice(at + 1) : [];
  if (!lines.length) return g;
  return {
    ...g,
    messages: [
      ...(g.messages ?? []),
      { title: `Week ${g.week}, ${g.year}`, lines },
    ],
  };
};
/** Weekly income of every county we hold. */
export const weeklyIncome = (gd: GameData, g: GameState): Resources =>
  g.counties.reduce(
    (sum, c, i) => {
      if (c.owner !== 'player') return sum;
      const inc = countyIncome(gd, g, i);
      return {
        gold: sum.gold + inc.gold,
        material: sum.material + inc.material,
        men: sum.men + inc.men,
        food: sum.food + inc.food,
      };
    },
    { gold: 0, material: 0, men: 0, food: 0 }
  );

/** Kinds of the training table: only what the current armament level lets us train, packed from the top row. */
export const trainable = (g: GameState) =>
  KINDS.filter((k) => ARMAMENT_NEEDED[k] <= g.armament);
export const MACHINES: Kind[] = [5, 6, 7];
/** Stat columns of the original's table are one to five bars, scaled against the best unit of the column. */
export const statBars = (col: Record<number, number[]>, k: Kind) => {
  const v = col[k][0];
  if (v <= 0) return 0;
  const max = Math.max(...KINDS.map((x) => col[x][0]));
  return Math.max(1, Math.min(5, Math.round((5 * v) / max)));
};
