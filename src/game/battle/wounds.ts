/**
 * Wounds carry over between battles as a troop's health, the mean health
 * share of its units (0..1). A unit deploys with that share of its hit
 * points, and at least one. Seriously hurt units also walk slowly (see
 * `walkSpeed`).
 */
export const startingHp = (maxHp: number, troopHealth = 1): number =>
  Math.max(1, Math.round(maxHp * troopHealth));

/** Mean health share of the surviving units; a side with none counts as healthy. */
export const troopHealth = (shares: readonly number[]): number =>
  shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 1;
