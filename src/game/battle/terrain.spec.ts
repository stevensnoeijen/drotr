import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { CELL_STOPS_SHOT, decodeMap } from '../formats/map';
import { battleTerrain } from './terrain';

describe('battle terrain', () => {
  it('stops shots at the cells a county map marks with 0x1000000 (FUN_0045a520)', () => {
    expect(CELL_STOPS_SHOT).toBe(0x1000000);
    const buf = readFileSync('public/assets/shared/maps/fagaras.map');
    const map = decodeMap(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    );
    const terrain = battleTerrain(map);
    // Fagaras has 59 such cells, among them a block at x 94..97, y 0..7.
    let marked = 0;
    for (let x = 0; x < 256; x++) {
      for (let y = 0; y < 256; y++) if (terrain.stopsShot!(x, y)) marked++;
    }
    expect(marked).toBe(59);
    expect(terrain.stopsShot!(94, 3)).toBe(true);
    expect(terrain.stopsShot!(93, 3)).toBe(false);
  });
});
