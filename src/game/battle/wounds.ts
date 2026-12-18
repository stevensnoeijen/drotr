/**
 * Wounds carry over between battles with each unit (`UnitCondition.hp` in
 * `campaign/unit-condition.ts`), as its share of its full hit points. A unit
 * deploys with that share of its hit points, rounded, and at least one.
 * Seriously hurt units also walk slowly (see `walkSpeed`).
 */
export const startingHp = (maxHp: number, share = 1): number =>
  Math.max(1, Math.round(maxHp * share));
