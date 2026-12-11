import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { UnitEntity } from '~/engine/units/entity';

import type { Building, GameData } from '../data/gamedata';
import {
  applyBuildings,
  buildingTile,
  decodeMap,
  MAP_BYTES,
  TILE_PX,
  tileAt,
} from '../formats/map';
import { createRoofs, findHouses, houseTiles } from './roofs';

const gd = JSON.parse(
  readFileSync('public/assets/shared/gamedata.json', 'utf8')
) as GameData;
const buildingMap = new Uint8Array(
  readFileSync('public/assets/shared/maps/building.map')
).buffer;
/** A castle at county tile (50, 30). */
const castle = (kind: number, style: number): Building => ({
  county: 3,
  kind,
  style,
  x: 50,
  y: 30,
  src: gd.styles.find((s) => s.kind === kind && s.style === style)!.src,
});
const unit = (x: number, y: number, side: 0 | 1, hp = 10) =>
  ({
    position: { x, y },
    unit: { side },
    health: { hp, max: 10 },
  }) as UnitEntity;

describe('findHouses', () => {
  // The house of the smallest fortification takes tiles [2, 2, 8, 6).
  const [house] = findHouses(buildingMap, [castle(2, 0)], {});

  it('closes a house with the tiles the EXE copies from variant 1', () => {
    expect(house.tiles).toHaveLength(6 * 4);
    const tileOf = buildingTile(buildingMap);
    expect(house.tiles).toContainEqual({
      x: 55,
      y: 33,
      index: tileOf(1, 5, 3),
    });
  });

  it('covers the roof and front wall, not the ground around them', () => {
    expect(house.area).toEqual({
      x: 52 * TILE_PX + 36,
      y: 32 * TILE_PX,
      w: 6 * TILE_PX - 72,
      h: 3 * TILE_PX + 20,
    });
  });

  it('puts only the roof over the units, without the front wall', () => {
    const right = Math.max(...house.roof.map((r) => r.x * TILE_PX + r.src.w));
    const left = Math.min(...house.roof.map((r) => r.x * TILE_PX));
    const bottom = Math.max(...house.roof.map((r) => r.y * TILE_PX + r.src.h));
    expect(left).toBeCloseTo(house.area.x);
    expect(right).toBeCloseTo(house.area.x + house.area.w);
    expect(bottom).toBe(house.area.y + 3 * TILE_PX);
  });

  it('has roofs on an intact and a damaged castle, not on a ruin', () => {
    const list = [castle(3, 0), castle(2, 2)];
    expect(findHouses(buildingMap, list, {})).toHaveLength(7);
    expect(findHouses(buildingMap, list, { 0: 1 })).toHaveLength(7);
    expect(findHouses(buildingMap, list, { 0: 2 })).toHaveLength(3);
    expect(findHouses(buildingMap, [castle(1, 0)], {})).toEqual([]);
  });

  it('finds the inside under the roof of a damaged castle', () => {
    const bare = decodeMap(new ArrayBuffer(MAP_BYTES));
    const list = [castle(3, 4)];
    const intact = applyBuildings(bare, buildingMap, list, 0);
    const damaged = applyBuildings(bare, buildingMap, list, 1);
    for (const h of findHouses(buildingMap, list, { 0: 1 })) {
      for (const t of h.tiles) {
        expect(tileAt(damaged, t.x, t.y)).toBe(tileAt(intact, t.x, t.y));
      }
    }
    // Outside the houses it is still the damaged castle.
    expect(damaged.tiles).not.toEqual(intact.tiles);
  });
});

describe('createRoofs', () => {
  const houses = findHouses(buildingMap, [castle(2, 2)], {});
  const [a, b] = houses;
  const middle = (h: (typeof houses)[number]) => ({
    x: h.area.x + h.area.w / 2,
    y: h.area.y + h.area.h / 2,
  });

  it('starts with every roof on', () => {
    const roofs = createRoofs(houses);
    expect(roofs.closed()).toEqual(houses);
    expect(roofs.covers(middle(a))).toBe(true);
    expect(roofs.covers({ x: a.area.x - 1, y: a.area.y })).toBe(false);
  });

  it('takes the roof off the house under the pointer only, and puts it back', () => {
    const roofs = createRoofs(houses);
    expect(roofs.update(middle(a), [])).toBe(true);
    expect(roofs.closed()).toEqual(houses.slice(1));
    expect(roofs.covers(middle(a))).toBe(false);
    expect(roofs.covers(middle(b))).toBe(true);
    expect(roofs.update(middle(a), [])).toBe(false); // nothing to redraw
    expect(roofs.update(middle(b), [])).toBe(true);
    expect(roofs.closed()).not.toContain(b);
    expect(roofs.closed()).toContain(a);
    expect(roofs.update(null, [])).toBe(true);
    expect(roofs.closed()).toEqual(houses);
  });

  it("keeps the roof off while one of the player's living units is inside", () => {
    const roofs = createRoofs(houses);
    const { x, y } = middle(a);
    roofs.update(null, [unit(x, y, 0)]);
    expect(roofs.closed()).toEqual(houses.slice(1));
    roofs.update(middle(b), [unit(x, y, 0)]);
    expect(roofs.closed()).toEqual(houses.slice(2));
    roofs.update(null, [unit(a.area.x - 5, y, 0)]); // it walked out
    expect(roofs.closed()).toEqual(houses);
  });

  it('stays on over enemies and the dead', () => {
    const roofs = createRoofs(houses);
    const { x, y } = middle(a);
    expect(roofs.update(null, [unit(x, y, 1), unit(x, y, 0, 0)])).toBe(false);
    expect(roofs.closed()).toEqual(houses);
  });
});

describe('houseTiles', () => {
  it('lists the closed house tiles from the castle corner, variant 1', () => {
    const b = castle(2, 0);
    const tiles = houseTiles(buildingMap, b);
    // The only house of fortification style 0 is [2, 2, 8, 6).
    expect(tiles).toHaveLength(6 * 4);
    const tileOf = buildingTile(buildingMap);
    for (const t of tiles) {
      expect(t.x).toBeGreaterThanOrEqual(2);
      expect(t.x).toBeLessThan(8);
      expect(t.index).toBe(tileOf(1, b.src[0] + t.x, b.src[1] + t.y));
    }
  });

  it('has none for a ruin, a tower or a bridge', () => {
    expect(houseTiles(buildingMap, castle(2, 0), true)).toEqual([]);
    expect(houseTiles(buildingMap, castle(1, 0))).toEqual([]);
    expect(houseTiles(buildingMap, castle(0, 0))).toEqual([]);
  });

  it('covers every house of every fortification and stronghold style', () => {
    for (const s of gd.styles.filter((t) => t.kind === 2 || t.kind === 3)) {
      expect(houseTiles(buildingMap, s).length).toBeGreaterThan(0);
    }
  });
});
