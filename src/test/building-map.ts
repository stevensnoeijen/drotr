import { readFileSync } from 'node:fs';

import { createCellGrid } from '~/engine/grid/cell-grid';
import type { Building, GameData } from '~/game/data/gamedata';
import {
  applyBuildings,
  CELL_GRID,
  findGates,
  TILE_GRID,
  type CountyMap,
} from '~/game/formats/map';

/** The committed BUILDING.MAP (`npm run assets` copies it as it is). */
export const buildingMap = (): ArrayBuffer => {
  const b = readFileSync('public/assets/shared/maps/building.map');
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer;
};

/** Every architecture that can be built, from the committed game data. */
export const architectures = (): GameData['styles'] =>
  (
    JSON.parse(
      readFileSync('public/assets/shared/gamedata.json', 'utf8')
    ) as GameData
  ).styles;

/** A building of `kind` and `style` with its corner on county tile (x, y). */
export const buildingOf = (
  kind: number,
  style: number,
  x = 20,
  y = 20
): Building => ({
  county: 0,
  kind,
  style,
  x,
  y,
  src: architectures().find((s) => s.kind === kind && s.style === style)!.src,
});

/** An open county with the buildings on it, intact, and their gates. */
export function countyWith(buildings: Building[]) {
  const file = buildingMap();
  const open: CountyMap = {
    ...createCellGrid(CELL_GRID),
    tiles: new Uint32Array(TILE_GRID * TILE_GRID),
  };
  return {
    buildingMap: file,
    buildings,
    map: applyBuildings(open, file, buildings),
    gates: findGates(file, buildings),
  };
}
