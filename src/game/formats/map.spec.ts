import { describe, expect, it } from 'vitest';

import { architectures, buildingOf, countyWith } from '~/test/building-map';
import { hasCdFile, readCdFile } from '~/test/cd-assets';
import { cdGameData } from '~/test/game-data';

import {
  applyBuildings,
  CELL_BLOCKED,
  decodeMap,
  GATE_SITES,
  isBlocked,
  tileAt,
  tileSource,
} from './map';

const buffer = (b: Uint8Array) =>
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('decodeMap', () => {
  it('reads a synthetic map in the recovered layout', () => {
    const buf = new ArrayBuffer(0x50000);
    const v = new DataView(buf);
    v.setUint32((3 * 128 + 5) * 4, 0x567, true); // tile x=3,y=5 (column-major)
    v.setUint32(0x10000 + (9 * 256 + 7) * 4, CELL_BLOCKED, true); // cell x=9,y=7 (column-major)
    const m = decodeMap(buf);
    expect(m.size).toBe(256);
    expect(tileAt(m, 3, 5)).toBe(0x567);
    expect(isBlocked(m, 9, 7)).toBe(true);
    expect(isBlocked(m, 7, 9)).toBe(false);
    expect(isBlocked(m, -1, 0)).toBe(true);
  });

  it('rejects a file that is too short', () => {
    expect(() => decodeMap(new ArrayBuffer(16))).toThrow(/too short/);
  });

  it('maps tile indices into the 16-wide atlas', () => {
    expect(tileSource(17)).toEqual({ x: 40, y: 40 });
  });

  it.runIf(hasCdFile('COUNTIES/BRASOV.MAP'))(
    'decodes the real BRASOV.MAP',
    () => {
      const m = decodeMap(buffer(readCdFile('COUNTIES/BRASOV.MAP')));
      expect(Math.max(...m.tiles)).toBeLessThan(92 * 16); // all tiles inside the 3680px tile region
      const blocked = m.cells.filter((c) => c & CELL_BLOCKED).length;
      expect(blocked).toBe(12409);
    }
  );
});

describe('applyBuildings', () => {
  it.runIf(hasCdFile('COUNTIES/BUILDING.MAP') && hasCdFile('DRACULA.EXE'))(
    'stamps the Fagaras stronghold into the county map',
    () => {
      const gd = cdGameData()!;
      const m = decodeMap(buffer(readCdFile('COUNTIES/FAGARAS.MAP')));
      const keep = gd.buildings.find((x) => x.county === 3 && x.kind === 2)!;
      const out = applyBuildings(
        m,
        buffer(readCdFile('COUNTIES/BUILDING.MAP')),
        [keep]
      );
      let changed = 0;
      for (let i = 0; i < out.tiles.length; i++) {
        if (out.tiles[i] !== m.tiles[i]) changed++;
      }
      expect(changed).toBeGreaterThan(40); // walls, keep and courtyard
      let walls = 0;
      for (let cy = keep.y * 2; cy < (keep.y + 11) * 2; cy++) {
        for (let cx = keep.x * 2; cx < (keep.x + 11) * 2; cx++) {
          if (out.cells[cx * 256 + cy] & CELL_BLOCKED) walls++;
        }
      }
      expect(walls).toBeGreaterThan(100);
    }
  );
});

describe('findGates', () => {
  it.each(
    architectures()
      .filter((a) => a.kind >= 2)
      .map((a) => [a.kind, a.style])
  )(
    'finds only the real gates of a building of kind %i, style %i',
    (kind, style) => {
      const { gates } = countyWith([buildingOf(kind, style)]);
      // Fortification styles 3 to 5 have a gate but no site in the EXE.
      const sites = GATE_SITES[kind][style] ?? [];
      expect(gates).toHaveLength(sites.length || 1);
      expect(gates.filter((g) => g.shutTiles)).toHaveLength(sites.length);
      for (const g of gates) expect(g.cells).toHaveLength(2);
    }
  );
});
