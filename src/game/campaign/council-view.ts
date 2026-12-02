import { KINDS, type GameData } from '../data/gamedata';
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

/**
 * Kinds in the Training table, top to bottom: what the armament level allows, in the EXE's order (FUN_00435c96 and
 * FUN_00434c73 switch on the level: 1 swordsmen, crossbowmen, juggernaut; 2 adds knights and spies; 3 a catapult;
 * 4 and up a cannon).
 */
export const trainable = (g: GameState) =>
  KINDS.filter((k) => ARMAMENT_NEEDED[k] <= g.armament);
