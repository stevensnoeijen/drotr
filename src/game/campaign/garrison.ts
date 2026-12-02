import type { GameData, Kind } from '../data/gamedata';
import type { Army } from './state';

/** `FUN_00421a40(n)`: a random whole number below n. */
export const roll = (rand: () => number, n: number) => Math.floor(rand() * n);

/**
 * What one unit of each type counts for in a garrison, in "points": the EXE sizes garrisons in points
 * (FUN_0041a110 spends them, FUN_0041a6d0 counts them back). A group of five swordsmen or crossbowmen is one army
 * record worth 5, so every man counts 1; a knight is 3, a juggernaut 2, a catapult 4 and a cannon 5.
 */
export const UNIT_POINTS: Partial<Record<Kind, number>> = {
  0: 1,
  1: 1,
  3: 3,
  5: 2,
  6: 4,
  7: 5,
};

/** FUN_0041a6d0: the garrison points an army is worth. */
export const garrisonPoints = (army: Army) =>
  (Object.entries(UNIT_POINTS) as [string, number][]).reduce(
    (sum, [k, points]) => sum + (army[+k as Kind] ?? 0) * points,
    0
  );

const put = (army: Army, kind: Kind, n: number) => {
  army[kind] = (army[kind] ?? 0) + n;
};

/**
 * One group of a garrison (FUN_00417180): spends `points` on units according to the group's mode and returns
 * what it could not spend, which the caller carries over to the next group.
 *
 * Modes 0 and 1 are groups of five swordsmen or crossbowmen, 2 five of either, 3 knights, 4 a mix that includes
 * knights, juggernauts and artillery, and 5 artillery with an infantry half. Mode 6 (juggernauts) exists in the
 * EXE but nothing in a garrison asks for it.
 */
export function composeGroup(
  army: Army,
  points: number,
  mode: number,
  rand: () => number
): number {
  let p = points;
  switch (mode) {
    case 0:
    case 1: {
      const batches = Math.floor(p / 5);
      put(army, mode as Kind, batches * 5);
      return p % 5;
    }
    case 2: {
      for (let i = Math.floor(p / 5); i > 0; i--)
        put(army, roll(rand, 2) as Kind, 5);
      return p % 5;
    }
    case 3: {
      put(army, 3, Math.floor(p / 3));
      return p % 3;
    }
    case 4: {
      do {
        if (p > 4) {
          put(army, roll(rand, 2) === 0 ? 1 : 0, 5);
          p -= 5;
        }
        if (p > 2) {
          if (roll(rand, 10) < 7) {
            put(army, 3, 1);
            p -= 3;
          } else {
            put(army, 5, 1);
            p -= 2;
          }
        }
        if (p > 3) {
          if (roll(rand, 10) < 7) {
            put(army, 7, 1);
            p -= 5;
          } else {
            put(army, 6, 1);
            p -= 4;
          }
        }
      } while (p > 2);
      return p;
    }
    case 5: {
      const artillery = (n: number) => {
        while (n > 3) {
          if (roll(rand, 2) === 0) {
            put(army, 6, 1);
            n -= 4;
          } else {
            put(army, 7, 1);
            n -= 5;
          }
        }
        return n;
      };
      if (p < 7) return artillery(p);
      // the odd point goes to the artillery half
      const infantry = Math.floor(p / 2);
      const left = artillery((p % 2) + infantry);
      for (let n = infantry; n > 3;) {
        const r = roll(rand, 3);
        if (r < 2) {
          put(army, r as Kind, 5);
          n -= 5;
        } else {
          put(army, 3, 1);
          n -= 3;
        }
      }
      return left;
    }
    default:
      return p;
  }
}

/**
 * The garrison FUN_0041a110 raises with `points`: a county with buildings puts 40% in groups at its camp spots and
 * 60% into its buildings, a county without puts everything in the field.
 *
 * Observed: the 40/60 split, a random mode 0..5 per field group, the remainder of the division and each group's
 * unspent points carried to the next group, and building posts of kind 0 and 1 (modes 2 and 1). Not ported: the
 * camp spots' 1/2/4/6 weights (gamedata does not say which camp belongs to which weight, so camps share equally),
 * and the stronghold and fortification posts' own spread over their cells, which a campaign army has no use for
 * (they get the mixed mode 4).
 */
export function garrison(
  gd: GameData,
  county: number,
  points: number,
  rand: () => number
): Army {
  const army: Army = {};
  const posts = gd.buildings.filter((b) => b.county === county);
  const field = posts.length ? Math.floor((points * 4) / 10) : points;
  const inBuildings = posts.length ? Math.floor((points * 6) / 10) : 0;

  const groups = Math.max(1, gd.counties[county].camps.length);
  const share = Math.floor(field / groups);
  let carry = 0;
  for (let g = 0; g < groups; g++)
    carry = composeGroup(army, share + carry, roll(rand, 6), rand);
  composeGroup(army, (field % groups) + carry, roll(rand, 6), rand);

  const each = posts.length ? Math.floor(inBuildings / posts.length) : 0;
  posts.forEach((b, i) => {
    const mode = b.kind === 0 ? 2 : b.kind === 1 ? 1 : 4;
    // the first post takes what the even split leaves over
    composeGroup(
      army,
      each + (i === 0 ? inBuildings - each * posts.length : 0),
      mode,
      rand
    );
  });
  return army;
}

/** FUN_004152d0: the points a county starts with; Rasova 400, the rest 100..179 (Fagaras has its own opening). */
export const openingPoints = (name: string, rand: () => number): number =>
  name === 'Rasova' ? 400 : 100 + roll(rand, 80);
