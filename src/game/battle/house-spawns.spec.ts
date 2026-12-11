import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { createCellGrid } from '~/engine/grid/cell-grid';
import { openGround } from '~/engine/grid/open-ground';

import type { Army } from '../campaign/state';
import type { Building, CountyData, GameData } from '../data/gamedata';
import {
  applyBuildings,
  CELL_GRID,
  decodeMap,
  findGates,
  isBlocked,
  TILE_GRID,
  type CountyMap,
} from '../formats/map';
import { defendPoint, entryCell, inward } from './deploy';
import {
  garrisonArmy,
  placeArmy,
  type Field,
  type Placement,
} from './garrison';
import { footprint } from './unit-rules';

const file = (path: string) => {
  const b = readFileSync(path);
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer;
};
const gd = JSON.parse(
  readFileSync('public/assets/shared/gamedata.json', 'utf8')
) as GameData;
const buildingMap = file('public/assets/shared/maps/building.map');

/** Every kind of unit, enough of them to fill rows and spill over. */
const BIG: Army = { 0: 40, 1: 40, 3: 12, 5: 12, 6: 4, 7: 4 };

/**
 * Deploys the way a battle does: the ground counts the gates as open, the
 * attackers come in at the entry cell and the defenders garrison the castle.
 */
function deploy(
  map: CountyMap,
  buildings: Building[],
  county: Pick<CountyData, 'id' | 'camps'>,
  entry: { x: number; y: number }
) {
  const gates = findGates(buildingMap, buildings);
  const ground = openGround(
    (x, y) =>
      !isBlocked(map, x, y) ||
      gates.some((g) => g.cells.some((c) => c.x === x && c.y === y))
  );
  const field: Field = { map, ground, taken: new Set() };
  const defendAt = ground.near(defendPoint(buildings, entry));
  const defenders = garrisonArmy(
    field,
    { county: county.id, buildings, camps: county.camps, defendAt },
    BIG,
    1
  );
  const attackers = placeArmy(field, BIG, 0, ground.near(inward(entry, 0.08)));
  return { ground, placements: [...defenders, ...attackers] };
}

/** Every unit stands on free cells for its whole footprint and, unless it holds a tower, on ground everyone can reach. */
function expectClear(
  map: CountyMap,
  ground: ReturnType<typeof openGround>,
  placements: Placement[]
) {
  expect(placements.length).toBeGreaterThan(0);
  for (const p of placements) {
    const size = footprint(p.kind);
    for (let dx = 0; dx < size; dx++) {
      for (let dy = 0; dy < size; dy++) {
        const { x, y } = { x: p.cell.x + dx, y: p.cell.y + dy };
        expect(isBlocked(map, x, y)).toBe(false);
        if (!p.hold) expect(ground.onMain(x, y)).toBe(true);
      }
    }
  }
}

describe('where armies start', () => {
  describe.each(gd.counties.map((c) => [c.name, c.id] as const))(
    'in %s',
    (_, id) => {
      const cd = gd.counties[id];
      const buildings = gd.buildings.filter((b) => b.county === id);
      const map = applyBuildings(
        decodeMap(file(`public/assets/shared/maps/${cd.map}.map`)),
        buildingMap,
        buildings
      );

      it.each(cd.neighbours)('with an army from county %i', (from) => {
        const { ground, placements } = deploy(
          map,
          buildings,
          cd,
          entryCell(gd, id, from)
        );
        expectClear(map, ground, placements);
      });
    }
  );

  describe.each(gd.styles.filter((s) => s.kind >= 2))(
    'in a lone castle of kind $kind style $style',
    (s) => {
      const b: Building = {
        county: 0,
        kind: s.kind,
        style: s.style,
        x: 50,
        y: 50,
        src: s.src,
      };
      const land: CountyMap = {
        ...createCellGrid(CELL_GRID),
        tiles: new Uint32Array(TILE_GRID * TILE_GRID),
      };
      const map = applyBuildings(land, buildingMap, [b]);

      it('keeps everyone off the walls and out of shut rooms', () => {
        const { ground, placements } = deploy(
          map,
          [b],
          { id: 0, camps: [] },
          { x: 10, y: 128 }
        );
        expectClear(map, ground, placements);
      });
    }
  );
});
