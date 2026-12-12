import { KINDS, type GameData, type Kind } from '../data/gamedata';
import { BUILD_ORDER, type BuildKind } from './construction';
import { ARMAMENT_NEEDED } from './levels';
import {
  countyIncome,
  type Army,
  type GameState,
  type Resources,
} from './state';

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

/**
 * The Information tab's troops (FUN_00437d89): the county's units counted by kind, kinds in ascending order (the EXE
 * walks kinds 0..8), kinds without units left out.
 */
export const unitCounts = (army: Army): { kind: Kind; count: number }[] =>
  KINDS.filter((k) => (army[k] ?? 0) > 0).map((k) => ({
    kind: k,
    count: army[k]!,
  }));

/**
 * The Information tab's buildings (FUN_00437d89): the county's buildings counted by kind (bridge, tower,
 * fortification, stronghold), kinds in ascending order, kinds without buildings left out.
 */
export const buildingCounts = (
  buildings: readonly { kind: number }[]
): { kind: BuildKind; count: number }[] =>
  BUILD_ORDER.map((k) => ({
    kind: k,
    count: buildings.filter((b) => b.kind === k).length,
  })).filter((b) => b.count > 0);
