import type { Kind } from '../data/gamedata';
import { roll } from './garrison';
import type { Army, CountyState } from './state';

/** Army kinds in the order the EXE keeps them (ascending type number): the first one is the first to desert. */
const ORDER: Kind[] = [0, 1, 3, 5, 6, 7, 8];

/** How many men one army record holds (FUN_00441d4b): five swordsmen or crossbowmen, one of anything else. */
export const groupSize = (kind: Kind) => (kind === 0 || kind === 1 ? 5 : 1);

/**
 * How many armies the EXE counts for `n` units of a kind: it upkeeps and deserts whole army records, and swordsmen
 * and crossbowmen are one record per group of five, everything else one per unit.
 */
export const armyRecords = (kind: Kind, n: number) =>
  Math.ceil(n / groupSize(kind));

/** Food each of our armies eats a week (FUN_0043ebfb): one for swordsmen, crossbowmen and spies, two for the rest. */
export const FOOD_COST: Record<Kind, number> = {
  0: 1,
  1: 1,
  3: 2,
  5: 2,
  6: 2,
  7: 2,
  8: 1,
};

export interface Desertion {
  county: number;
  kind: Kind;
  /** The men who leave: one army record of the county's first kind. */
  units: number;
}

/**
 * The weekly food upkeep of the player's armies (FUN_0043ebfb). Armies are charged one after the other, county by
 * county; as soon as the food is gone each charge risks one army deserting (a 50% roll), in a random county of ours
 * that still has an army. That ends the week's upkeep: the armies after it are not charged. Food may end below zero.
 */
export function chargeFood(
  counties: CountyState[],
  food: number,
  rand: () => number
): { food: number; deserted?: Desertion } {
  for (const c of counties) {
    if (c.owner !== 'player') continue;
    for (const kind of ORDER)
      for (let i = armyRecords(kind, c.army[kind] ?? 0); i > 0; i--) {
        food -= FOOD_COST[kind];
        if (food > 0 || roll(rand, 100) >= 50) continue;
        const holds = counties
          .map((x, county) => ({ x, county }))
          .filter(
            ({ x }) => x.owner !== 'sultan' && firstKind(x.army) !== undefined
          );
        const { x, county } = holds[roll(rand, holds.length)];
        const first = firstKind(x.army)!;
        return {
          food,
          deserted: {
            county,
            kind: first,
            units: Math.min(x.army[first] ?? 0, first <= 1 ? 5 : 1),
          },
        };
      }
  }
  return { food };
}

const firstKind = (army: Army) => ORDER.find((k) => (army[k] ?? 0) > 0);

/** Armies of these kinds cost the Sultan one gold each a week (FUN_0043df91); his catapults and cannons are free. */
const SULTAN_PAYS: Kind[] = [0, 1, 3, 5];

/** The Sultan's weekly gold upkeep: one per army of swordsmen, crossbowmen, knights or juggernauts. */
export function sultanUpkeep(counties: CountyState[]): number {
  let gold = 0;
  for (const c of counties)
    if (c.owner === 'sultan')
      for (const k of SULTAN_PAYS) gold += armyRecords(k, c.army[k] ?? 0);
  return gold;
}
