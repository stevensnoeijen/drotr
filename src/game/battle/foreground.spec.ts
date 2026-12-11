import { describe, expect, it } from 'vitest';

import { architectures, buildingMap, buildingOf } from '~/test/building-map';

import type { Building } from '../data/gamedata';
import { structureTiles } from '../formats/structure-tiles';
import { foregroundTiles as tilesOver } from './foreground';
import type { StructureState } from './structures';

const building = (kind: number, style: number): Building =>
  ({ county: 3, kind, style, x: 50, y: 30, src: [0, 0, 1, 1] }) as Building;

/** With every tile of the building in one state. */
const foregroundTiles = (b: Building, state: StructureState = 0) =>
  tilesOver(b, () => state);

describe('foregroundTiles', () => {
  it('covers the doorway of a lone tower with its battlements', () => {
    expect(foregroundTiles(building(1, 0))).toEqual([
      { x: 50, y: 31, src: { x: 0x1e0, y: 0xff0 } },
      { x: 50, y: 32, src: { x: 0x1e0, y: 0x1018 } },
      { x: 51, y: 31, src: { x: 0x208, y: 0xff0 } },
    ]);
  });

  it('puts the wall over the three tiles of a gate, crumbled when damaged', () => {
    const gate = (damage?: 1) => foregroundTiles(building(2, 0), damage);
    expect(gate().slice(0, 3)).toEqual([
      { x: 54, y: 38, src: { x: 0x140, y: 0xed8 } },
      { x: 55, y: 38, src: { x: 0x168, y: 0xed8 } },
      { x: 56, y: 38, src: { x: 0x190, y: 0xed8 } },
    ]);
    expect(
      gate(1)
        .slice(0, 3)
        .map((t) => t.src.y)
    ).toEqual([0xf00, 0xf00, 0xf00]);
    expect(gate(1).slice(3)).toEqual(gate().slice(3));
  });

  it('has both gates of the largest strongholds', () => {
    for (const [style, rows] of [
      [2, [67, 54]],
      [5, [71, 58]],
    ] as const) {
      const gates = foregroundTiles(building(3, style)).filter(
        (t) => t.src.y === 0xed8
      );
      expect([...new Set(gates.map((t) => t.y))]).toEqual(rows);
    }
  });

  it('leaves nothing over a ruin or a bridge', () => {
    expect(foregroundTiles(building(2, 0), 2)).toEqual([]);
    expect(foregroundTiles(building(0, 3))).toEqual([]);
  });

  it('goes by the state of each tile', () => {
    const fort = building(2, 0);
    const gate = tilesOver(fort, (x, y) =>
      x === 54 ? 1 : x === 55 ? 2 : y === 38 ? 0 : undefined
    );
    expect(gate).toEqual([
      { x: 54, y: 38, src: { x: 0x140, y: 0xf00 } },
      { x: 56, y: 38, src: { x: 0x190, y: 0xed8 } },
      { x: 53, y: 38, src: { x: 0x230, y: 0x1018 } },
      { x: 58, y: 38, src: { x: 0x230, y: 0x1018 } },
    ]);
  });

  it('stands only on tiles that have hit points', () => {
    for (const { kind, style } of architectures().filter((a) => a.kind)) {
      const b = buildingOf(kind, style);
      const solid = new Set(
        structureTiles(buildingMap(), b).map((t) => `${t.x},${t.y}`)
      );
      const all = foregroundTiles(b);
      expect(all.filter((t) => !solid.has(`${t.x},${t.y}`))).toEqual([]);
    }
  });
});
