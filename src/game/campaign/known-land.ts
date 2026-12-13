import { Fog, FogGrid } from '~/engine/grid/fog';

import { TILE_GRID } from '../formats/map';
import type { GameState } from './state';

/**
 * Each county's battle fog is kept for the whole campaign. The EXE has twelve 130x130 grids (0x756450 + county *
 * 0x4204), saved with the game (FUN_00416230, FUN_00416880): all 2, unexplored, for a new game (FUN_00416e10) and
 * after a lost one (FUN_00449017), all 1, known land, for a county we win (FUN_00449017) and the spies' map report
 * (FUN_004493fc), and otherwise what the last battle there left of it. A county keeps it as `CountyState.fog`, as
 * runs of fog levels (`FogGrid.encodeRuns`); a county without one is all unexplored.
 */
export const ALL_KNOWN = new FogGrid(TILE_GRID, Fog.Known).encodeRuns();

/**
 * What a county keeps of a battle's fog: the land in sight at its end is only known land in the next battle there
 * (every battle tick FUN_00450510 turns 0 into 1 before our units look around again).
 */
export function knownAfter(fog: FogGrid): string {
  const kept = fog.clone();
  kept.fadeSight();
  return kept.encodeRuns();
}

/** The battle fog a county starts a battle with: what it keeps, or all known land in a county of ours (FUN_0044a4e0). */
export function battleFog(kept: string | undefined, ownCounty: boolean) {
  const fog = new FogGrid(TILE_GRID, Fog.Unexplored);
  if (ownCounty) fog.fill(Fog.Known);
  else if (kept) fog.loadRuns(kept);
  return fog;
}

/** A save from before counties kept their fog: the counties our spies have mapped are known land. */
export const withKnownLand = (s: GameState): GameState =>
  // a save as read may lack its counties: leave that to whoever reads them
  s.counties?.some((c) => c.intel?.map && c.fog === undefined)
    ? {
        ...s,
        counties: s.counties.map((c) =>
          c.intel?.map && c.fog === undefined ? { ...c, fog: ALL_KNOWN } : c
        ),
      }
    : s;
