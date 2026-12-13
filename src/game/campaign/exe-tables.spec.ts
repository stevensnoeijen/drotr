import { beforeAll, describe, expect, it } from 'vitest';

import { hasCdFile, readCdFile } from '~/test/cd-assets';

import {
  openDraculaExe,
  type DraculaExe,
} from '../../../scripts/assets/exe/dracula-exe';
import { readI32, readVa } from '../../../scripts/assets/exe/pe';
import {
  INCOME_ROUNDING,
  REPAIR_FACTOR,
  UPGRADE_FACTOR,
  buildPrice,
  incomeFactor,
  strength,
  type BuildKind,
} from './construction';
import { UPGRADE_GOLD, UPGRADE_WEEKS } from './levels';

/** The council constructor that fills the construction price tables. */
const COUNCIL_CONSTRUCTOR = [0x431fc2, 0x433192] as const;
const PRICE = { gold: 0x750f70, material: 0x6f0d20, weeks: 0x74f988 };
/** The end of the week, which sets the income factor 0x48e9f0 when a castle is finished. */
const END_OF_WEEK = [0x43ebfb, 0x4400bb] as const;
const INCOME_FACTOR = 0x48e9f0;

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
    it('match the income factors the end of the week sets', () => {
      // FUN_0043ebfb writes the double 0x48e9f0 as two dwords, `mov dword [addr], imm32` (c7 05 addr imm32): 1.0
      // before the counties, then fortification styles 0..2 and stronghold styles 0..5, in code order
      const [from, to] = END_OF_WEEK;
      const code = readVa(exe.image, from, to - from);
      const storesTo = (addr: number) => {
        const values: number[] = [];
        for (let i = 0; i + 10 <= code.length; i++) {
          const v = new DataView(code.buffer, code.byteOffset + i, 10);
          if (v.getUint16(0) === 0xc705 && v.getUint32(2, true) === addr)
            values.push(v.getUint32(6, true));
        }
        return values;
      };
      const lo = storesTo(INCOME_FACTOR),
        hi = storesTo(INCOME_FACTOR + 4);
      const factors = lo.map((l, i) => {
        const v = new DataView(new ArrayBuffer(8));
        v.setUint32(0, l, true);
        v.setUint32(4, hi[i], true);
        return v.getFloat64(0, true);
      });
      expect(hi).toHaveLength(lo.length);
      expect(factors).toEqual([
        1,
        ...[0, 1, 2].map((st) => incomeFactor(2, st)),
        ...[0, 1, 2, 3, 4, 5].map((st) => incomeFactor(3, st)),
      ]);
      expect(double(0x4691d8)).toBe(INCOME_ROUNDING);
    });
    it('match the strength a repair weighs the damage against', () => {
      const table = ints(0x48e990, 24);
      const kinds: BuildKind[] = [0, 1, 2, 3];
      expect(table).toEqual(
        kinds.flatMap((k) =>
          [0, 1, 2, 3, 4, 5].map((style) => strength(k, style))
        )
      );
      // bridges and towers have none, so their repair always costs the full share
      expect(table.slice(0, 12).every((v) => v === 0)).toBe(true);
    });
  }
);
