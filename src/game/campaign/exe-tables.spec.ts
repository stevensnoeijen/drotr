import { beforeAll, describe, expect, it } from 'vitest';

import { hasCdFile, readCdFile } from '~/test/cd-assets';

import {
  openDraculaExe,
  type DraculaExe,
} from '../../../scripts/assets/exe/dracula-exe';
import { readI32, readVa } from '../../../scripts/assets/exe/pe';
import {
  REPAIR_FACTOR,
  UPGRADE_FACTOR,
  buildPrice,
  type BuildKind,
} from './construction';
import { UPGRADE_GOLD, UPGRADE_WEEKS } from './levels';

/** The council constructor that fills the construction price tables. */
const COUNCIL_CONSTRUCTOR = [0x431fc2, 0x433192] as const;
const PRICE = { gold: 0x750f70, material: 0x6f0d20, weeks: 0x74f988 };

// The level and construction tables are written out in the source with the EXE addresses they come from; these
// tests read them back from the original executable, so they run only with the CD. Bridge and tower prices are
// written by indexed loops rather than literal stores, so only the fortification and stronghold ones are read back.
describe.runIf(hasCdFile('DRACULA.EXE'))(
  'tables taken from DRACULA.EXE',
  () => {
    let exe: DraculaExe;
    const ints = (va: number, n: number) =>
      Array.from({ length: n }, (_, i) => readI32(exe.image, va + 4 * i));
    const double = (va: number) => {
      const b = readVa(exe.image, va, 8);
      return new DataView(b.buffer, b.byteOffset, 8).getFloat64(0, true);
    };
    beforeAll(() => {
      exe = openDraculaExe(readCdFile('DRACULA.EXE'));
    });

    it('match the armament and architecture upgrade tables', () => {
      expect(ints(0x48eaa0, 5)).toEqual(UPGRADE_GOLD.armament);
      expect(ints(0x48eab8, 5)).toEqual(UPGRADE_WEEKS.armament);
      expect(ints(0x48ead0, 4)).toEqual(UPGRADE_GOLD.architecture);
      expect(ints(0x48eae0, 4)).toEqual(UPGRADE_WEEKS.architecture);
    });
    it('match the repair and upgrade factors', () => {
      expect(double(0x469198)).toBe(REPAIR_FACTOR);
      expect(double(0x4691a0)).toBe(UPGRADE_FACTOR);
    });
    it('match the fortification and stronghold prices the council constructor stores', () => {
      const stores = exe.literals(COUNCIL_CONSTRUCTOR);
      const at = (kind: BuildKind, style: number) => {
        const i = (kind * 0x2a + style) * 4;
        return {
          gold: stores.get(PRICE.gold + i),
          material: stores.get(PRICE.material + i),
          weeks: stores.get(PRICE.weeks + i),
        };
      };
      for (let style = 0; style < 6; style++) {
        expect(at(2, style)).toEqual(buildPrice(2, style));
        expect(at(3, style)).toEqual(buildPrice(3, style));
      }
    });
    it('give bridges and towers no strength, so a repair always costs their full share', () => {
      const strength = ints(0x48e990, 24);
      expect(strength.slice(0, 12).every((v) => v === 0)).toBe(true);
      expect(strength.slice(12).every((v) => v > 0)).toBe(true);
    });
  }
);
