import type { GameData, UnitSpriteType } from '~/game/data/gamedata';

import {
  openDraculaExe,
  type DraculaExe,
} from '../../scripts/assets/exe/dracula-exe';
import { extractGameData } from '../../scripts/assets/exe/gamedata';
import { extractUnitSprites } from '../../scripts/assets/exe/unit-sprites';
import { hasCdFile, readCdFile } from './cd-assets';

/**
 * Game data for tests, extracted from the local CD's DRACULA.EXE the way
 * `npm run assets` does it, so tests never depend on a previous asset build.
 * Without the CD these return undefined and the tests that need them skip.
 */
let exe: DraculaExe | undefined;
const openExe = (): DraculaExe | undefined => {
  if (!exe && hasCdFile('DRACULA.EXE')) {
    exe = openDraculaExe(readCdFile('DRACULA.EXE'));
  }
  return exe;
};

let gameData: GameData | undefined;
export function cdGameData(): GameData | undefined {
  const e = openExe();
  if (e && !gameData) gameData = extractGameData(e);
  // A fresh copy, so a test cannot change what the next one sees.
  return gameData && structuredClone(gameData);
}

export function cdUnitSprites(): UnitSpriteType[] | undefined {
  const e = openExe();
  return e && extractUnitSprites(e);
}

/** Whether the CD's executable is here to extract game data from. */
export const hasCdGameData = (): boolean => hasCdFile('DRACULA.EXE');
