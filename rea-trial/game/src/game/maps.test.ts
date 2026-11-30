import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import { applyBuildings, CELL_BLOCKED, CELL_GRID, decodeMap, findGates, isBlocked } from '../formats/map';
import type { GameData } from '../data/gamedata';
import { findPath } from './pathfinding';
import { defendPoint, entryCell, inward, openGround } from './deploy';

const dir = new URL('../../public/assets/', import.meta.url).pathname;
const gd = JSON.parse(fs.readFileSync(dir + 'gamedata.json', 'utf8')) as GameData;
const load = (f: string) => { const b = fs.readFileSync(dir + 'maps/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const building = load('building.map');

describe.each(gd.counties.map((c) => [c.name, c] as const))('county map %s', (_, cd) => {
  const buildings = gd.buildings.filter((b) => b.county === cd.id);
  const map = applyBuildings(decodeMap(load(`${cd.map}.map`)), building, buildings);
  const gates = findGates(building, buildings);
  const wasShut = gates.every((g) => g.cells.every((c) => isBlocked(map, c.x, c.y)));
  for (const g of gates) for (const c of g.cells) map.cells[c.x * CELL_GRID + c.y] &= ~CELL_BLOCKED; // gates open
  const passable = (x: number, y: number) => !isBlocked(map, x, y);
  const ground = openGround(passable);

  it('gives every stronghold and fortification a gate that leads outside', () => {
    const keeps = buildings.map((b, i) => [b, i] as const).filter(([b]) => b.kind >= 2);
    for (const [, i] of keeps) expect(gates.some((g) => g.building === i)).toBe(true);
    expect(wasShut).toBe(true);
  });

  it('has garrison camp spots on open ground', () => {
    expect(cd.camps.length).toBeGreaterThan(0);
    const bare = decodeMap(load(`${cd.map}.map`));
    for (const [x, y] of cd.camps) {
      expect(isBlocked(bare, x, y)).toBe(false);
      const n = ground.near({ x, y }); expect(Math.hypot(n.x - x, n.y - y)).toBeLessThan(8); // a building may stand on it
    }
  });

  it('places every building inside the 128x128 tile grid', () => {
    for (const b of buildings) {
      expect(b.x + b.src[2] - b.src[0]).toBeLessThanOrEqual(128);
      expect(b.y + b.src[3] - b.src[1]).toBeLessThanOrEqual(128);
    }
  });

  it.each(cd.neighbours.map((n) => [gd.counties[n].name, n] as const))('an army from %s can reach the defenders', (_, n) => {
    const e = entryCell(gd, cd.id, n);
    expect(e.x).toBeGreaterThanOrEqual(0); expect(e.x).toBeLessThan(CELL_GRID);
    expect(e.y).toBeGreaterThanOrEqual(0); expect(e.y).toBeLessThan(CELL_GRID);
    const start = ground.near(inward(e, 0.08));
    expect(Math.hypot(start.x - e.x, start.y - e.y)).toBeLessThan(60); // still deploys near its own border
    const keep = defendPoint(buildings, e);
    expect(ground.onMain(keep.x, keep.y) || !passable(keep.x, keep.y)).toBe(true); // the courtyard joins the land once its gate opens
    expect(findPath(passable, CELL_GRID, start, ground.near(keep))).not.toBeNull();
    for (const [x, y] of cd.camps) expect(findPath(passable, CELL_GRID, start, ground.near({ x, y }))).not.toBeNull();
  });
});
