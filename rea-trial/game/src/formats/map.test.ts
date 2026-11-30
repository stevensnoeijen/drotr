import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { decodeMap, isBlocked, tileAt, tileSource, CELL_BLOCKED } from './map';

const file = '/home/steven/drotr/.cd/COUNTIES/BRASOV.MAP';
const hasCd = fs.existsSync(file);

describe('decodeMap', () => {
  it('reads a synthetic map in the recovered layout', () => {
    const buf = new ArrayBuffer(0x50000); const v = new DataView(buf);
    v.setUint32((3 * 128 + 5) * 4, 0x567, true); // tile x=3,y=5 (column-major)
    v.setUint32(0x10000 + (9 * 256 + 7) * 4, CELL_BLOCKED, true); // cell x=9,y=7 (column-major)
    const m = decodeMap(buf);
    expect(tileAt(m, 3, 5)).toBe(0x567);
    expect(isBlocked(m, 9, 7)).toBe(true);
    expect(isBlocked(m, 7, 9)).toBe(false);
    expect(isBlocked(m, -1, 0)).toBe(true);
  });
  it('maps tile indices into the 16-wide atlas', () => {
    expect(tileSource(17)).toEqual({ x: 40, y: 40 });
  });
  it.runIf(hasCd)('decodes the real BRASOV.MAP', () => {
    const b = fs.readFileSync(file);
    const m = decodeMap(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    expect(Math.max(...m.tiles)).toBeLessThan(92 * 16); // all tiles inside the 3680px tile region
    const blocked = m.cells.filter((c) => c & CELL_BLOCKED).length;
    expect(blocked).toBe(12409);
  });
});

describe('applyBuildings', () => {
  const bm = '/home/steven/drotr/.cd/COUNTIES/BUILDING.MAP';
  it.runIf(hasCd && fs.existsSync(bm))('stamps the Fagaras stronghold into the county map', async () => {
    const { applyBuildings } = await import('./map');
    const gd = JSON.parse(fs.readFileSync(new URL('../../public/assets/gamedata.json', import.meta.url), 'utf8'));
    const f = fs.readFileSync('/home/steven/drotr/.cd/COUNTIES/FAGARAS.MAP'); const b = fs.readFileSync(bm);
    const m = decodeMap(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength));
    const keep = gd.buildings.find((x: { county: number; kind: number }) => x.county === 3 && x.kind === 2);
    const out = applyBuildings(m, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), [keep]);
    let changed = 0; for (let i = 0; i < out.tiles.length; i++) if (out.tiles[i] !== m.tiles[i]) changed++;
    expect(changed).toBeGreaterThan(40); // walls, keep and courtyard
    let walls = 0; for (let cy = keep.y * 2; cy < (keep.y + 11) * 2; cy++) for (let cx = keep.x * 2; cx < (keep.x + 11) * 2; cx++) if (out.cells[cx * 256 + cy] & CELL_BLOCKED) walls++;
    expect(walls).toBeGreaterThan(100);
  });
});
