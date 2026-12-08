import { beforeAll, describe, expect, it } from 'vitest';

import { openGround, type OpenGround } from '~/engine/grid/open-ground';
import { findPath } from '~/engine/grid/pathfinding';
import { readCdFile } from '~/test/cd-assets';
import { cdGameData, hasCdGameData } from '~/test/game-data';

import { COUNTY_NAMES } from '../../../scripts/assets/exe/gamedata';
import type { Building, CountyData, GameData } from '../data/gamedata';
import {
  applyBuildings,
  CELL_BLOCKED,
  CELL_GRID,
  decodeMap,
  findGates,
  GATE_SITES,
  isBlocked,
  tileAt,
  type CountyMap,
} from '../formats/map';
import { defendPoint, entryCell, inward } from './deploy';

const load = (name: string) => {
  const b = readCdFile(`COUNTIES/${name.toUpperCase()}.MAP`);
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer;
};

// The maps and game data are original game content: these run only with the CD.
describe
  .runIf(hasCdGameData())
  .each(COUNTY_NAMES.map((name, id) => [name, id]))(
  'county map %s',
  (_, id) => {
    let gd: GameData;
    let cd: CountyData;
    let buildings: Building[];
    let map: CountyMap;
    let wasShut: boolean;
    let gates: ReturnType<typeof findGates>;
    let ground: OpenGround;
    const passable = (x: number, y: number) => !isBlocked(map, x, y);

    beforeAll(() => {
      gd = cdGameData()!;
      cd = gd.counties[id as number];
      const building = load('building');
      buildings = gd.buildings.filter((b) => b.county === cd.id);
      map = applyBuildings(decodeMap(load(cd.map)), building, buildings);
      gates = findGates(building, buildings);
      wasShut = gates.every((g) =>
        g.cells.every((c) => isBlocked(map, c.x, c.y))
      );
      for (const g of gates) {
        for (const c of g.cells)
          map.cells[c.x * CELL_GRID + c.y] &= ~CELL_BLOCKED; // gates open
      }
      ground = openGround(passable);
    });

    it('gives every stronghold and fortification a gate that leads outside', () => {
      const keeps = buildings
        .map((b, i) => [b, i] as const)
        .filter(([b]) => b.kind >= 2);
      for (const [, i] of keeps) {
        expect(gates.some((g) => g.building === i)).toBe(true);
      }
      expect(wasShut).toBe(true);
    });

    it("draws each gate at the EXE's gate site, shut and open, grass or stone floor", () => {
      buildings.forEach((b, i) => {
        const sites = GATE_SITES[b.kind]?.[b.style] ?? [];
        const own = gates.filter((g) => g.building === i && g.shutTiles);
        expect(own).toHaveLength(sites.length);
        sites.forEach((site) => {
          const g = own.find(
            (o) =>
              o.shutTiles![0].x === b.x + site.x &&
              o.shutTiles![0].y === b.y + site.y + 1
          )!;
          expect(g).toBeDefined();
          const f = 3 * site.floor;
          const row = (first: number) => [
            first + f,
            first + f + 1,
            first + f + 2,
          ];
          const top = (t: typeof g.tiles) =>
            t.filter((_, j) => j % 2 === 0).map((x) => x.index);
          const bottom = (t: typeof g.tiles) =>
            t.filter((_, j) => j % 2 === 1).map((x) => x.index);
          expect(top(g.shutTiles!)).toEqual(row(0x520));
          expect(bottom(g.shutTiles!)).toEqual(row(0x530));
          expect(top(g.openTiles!)).toEqual(row(0x5a0));
          expect(bottom(g.openTiles!)).toEqual(row(0x5b0));
          // The map's own intact building shows the same shut doors.
          for (const t of g.shutTiles!.filter((_, j) => j % 2 === 0)) {
            expect(tileAt(map, t.x, t.y)).toBe(t.index);
          }
          // The gate's cells lie in the block's top row.
          for (const c of g.cells) {
            expect(Math.floor(c.y / 2)).toBe(b.y + site.y + 1);
          }
        });
      });
    });

    it('has garrison camp spots on open ground', () => {
      expect(cd.camps.length).toBeGreaterThan(0);
      const bare = decodeMap(load(cd.map));
      for (const [x, y] of cd.camps) {
        expect(isBlocked(bare, x, y)).toBe(false);
        const n = ground.near({ x, y });
        expect(Math.hypot(n.x - x, n.y - y)).toBeLessThan(8); // a building may stand on it
      }
    });

    it('places every building inside the 128x128 tile grid', () => {
      for (const b of buildings) {
        expect(b.x + b.src[2] - b.src[0]).toBeLessThanOrEqual(128);
        expect(b.y + b.src[3] - b.src[1]).toBeLessThanOrEqual(128);
      }
    });

    it('lets an army from every neighbour reach the defenders and the camps', () => {
      for (const n of cd.neighbours) {
        const e = entryCell(gd, cd.id, n);
        expect(e.x).toBeGreaterThanOrEqual(0);
        expect(e.x).toBeLessThan(CELL_GRID);
        expect(e.y).toBeGreaterThanOrEqual(0);
        expect(e.y).toBeLessThan(CELL_GRID);
        const start = ground.near(inward(e, 0.08));
        // Still deploys near its own border.
        expect(Math.hypot(start.x - e.x, start.y - e.y)).toBeLessThan(60);
        const keep = defendPoint(buildings, e);
        // The courtyard joins the land once its gate opens.
        expect(ground.onMain(keep.x, keep.y) || !passable(keep.x, keep.y)).toBe(
          true
        );
        expect(
          findPath(passable, CELL_GRID, start, ground.near(keep))
        ).not.toBeNull();
        for (const [x, y] of cd.camps) {
          expect(
            findPath(passable, CELL_GRID, start, ground.near({ x, y }))
          ).not.toBeNull();
        }
      }
    });
  }
);
