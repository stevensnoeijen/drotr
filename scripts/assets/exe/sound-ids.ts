/**
 * Sound ids: FUN_00424400 loads every sound with FUN_00423ff0("Audio\<Dir>\NN.wg", 4)
 * in a fixed order, and a sound's id is its place in that order (93 sounds:
 * Council 00-13, 16-41, 14, 15, then Battle in a shuffled order). The
 * play functions (FUN_00424b90, FUN_00424dd0, FUN_00424ca0, FUN_00424bb0)
 * take that id.
 */
import { FUNCTIONS, type DraculaExe } from './dracula-exe';
import { readCString } from './pe';
import { GameDataError } from './gamedata';

const LOAD_SOUND = 0x423ff0;

/** The sounds in id order, as `<Dir>/<NN>` (e.g. `Council/00`). */
export function extractSoundIds(exe: DraculaExe): string[] {
  return exe
    .constants(FUNCTIONS.soundLoader)
    .calls.filter((c) => c.target === LOAD_SOUND)
    .map((c) => {
      const va = c.args[0];
      if (va === undefined) {
        throw new GameDataError(
          `sound load at 0x${c.va.toString(16)} has no constant file name`
        );
      }
      const file = readCString(exe.image, va >>> 0);
      const m = /^Audio\\([^\\]+)\\([^\\]+)\.wg$/i.exec(file);
      if (!m) {
        throw new GameDataError(`unexpected sound file name "${file}"`);
      }
      return `${m[1]}/${m[2]}`;
    });
}
