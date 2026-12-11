import { setFlags } from '~/engine/grid/cell-grid';

import type { Building } from '../data/gamedata';
import {
  TILE_GRID,
  type CountyMap,
  type Gate,
  type PlacedTile,
} from '../formats/map';
import { structureTiles, type StructureTile } from '../formats/structure-tiles';

/** Hit points of every wall, tower and gate tile at the start (FUN_0040f8a0). */
export const STRUCTURE_HP = 255;
/** A tile with this many hit points or fewer is damaged (FUN_00410eb0 tests `< 0xb5`). */
export const DAMAGED_HP = 180;
/** Hit points of a destroyed tile (FUN_00410eb0). */
const DESTROYED_HP = -1;

/** Intact, damaged or destroyed: also the variant of BUILDING.MAP that shows it. */
export type StructureState = 0 | 1 | 2;

/** The state hit points stand for (FUN_00412110). */
export const stateOfHp = (hp: number): StructureState =>
  hp > DAMAGED_HP ? 0 : hp > 0 ? 1 : 2;

/** A tile's hit points in a save: county tile x and y, then the hit points. */
export type SavedStructure = [x: number, y: number, hp: number];

/** One wall, tower or gate tile standing (or lying) on the battlefield. */
interface Structure extends StructureTile {
  building: number;
  hp: number;
}

/** The tiles of a gate, which break as one. */
interface GateTiles {
  /** The doors: the row the gateway is in. */
  doors: Structure[];
  /** The wall over them, left to right; none for a gate the EXE has no site for. */
  over: Structure[];
}

/**
 * The walls, towers and gates of the county's buildings with the hit points
 * of every tile, and the county map kept in step with them: each tile shows
 * and blocks like its state's variant of BUILDING.MAP, so one castle can be
 * part intact, part damaged and part ruin.
 */
export interface Structures {
  /** State of the structure on a county tile, or undefined where there is none. */
  state(x: number, y: number): StructureState | undefined;
  /** Index of the gate a county tile belongs to, or undefined. */
  gateAt(x: number, y: number): number | undefined;
  /**
   * Hits the structure on a county tile (FUN_00410eb0). A tile destroyed
   * shakes the eight around it: the intact ones end up damaged. Returns
   * whether it was destroyed, or undefined if nothing stands there.
   */
  hit(x: number, y: number, damage: number): 'hit' | 'destroyed' | undefined;
  /** The tiles whose look changed since the battle started, as they look now. */
  changed(): PlacedTile[];
  /**
   * The state each building is left in, for the campaign: damaged if any of
   * its tiles is, ruined once half of them are destroyed (design choice: the
   * campaign keeps one state per building). Intact ones are left out.
   */
  damage(): Record<number, 1 | 2>;
  /** The tiles that lost hit points, for a save. */
  save(): SavedStructure[];
}

export interface StructuresOptions {
  /** The county map with the buildings stamped intact; changed in place. */
  map: CountyMap;
  buildingMap: ArrayBuffer;
  buildings: readonly Building[];
  /** The buildings' gates (`findGates`). */
  gates: readonly Gate[];
  /** The buildings' state before the battle: 1 damaged, 2 ruined. */
  damage?: Record<number, 1 | 2>;
  /** Hit points of a saved battle. */
  resume?: readonly SavedStructure[];
  /** Called after a hit changed the state of any tile. */
  onChange?: () => void;
}

const keyOf = (x: number, y: number) => x * TILE_GRID + y;

export function createStructures(opts: StructuresOptions): Structures {
  const { map } = opts;
  const tiles = new Map<number, Structure>();
  const saved = new Map(opts.resume?.map(([x, y, hp]) => [keyOf(x, y), hp]));
  opts.buildings.forEach((b, building) => {
    const before = opts.damage?.[building];
    const start =
      before === 2 ? DESTROYED_HP : before ? DAMAGED_HP : STRUCTURE_HP;
    for (const t of structureTiles(opts.buildingMap, b)) {
      const key = keyOf(t.x, t.y);
      tiles.set(key, { ...t, building, hp: saved.get(key) ?? start });
    }
  });
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < TILE_GRID && y < TILE_GRID
      ? tiles.get(keyOf(x, y))
      : undefined;

  const gates = opts.gates.map((g): GateTiles => {
    const placed = (list: { x: number; y: number }[]) =>
      list.flatMap(({ x, y }) => at(x, y) ?? []);
    if (!g.shutTiles) return { doors: placed(g.tiles), over: [] };
    const y = Math.min(...g.shutTiles.map((t) => t.y));
    const row = g.shutTiles.filter((t) => t.y === y);
    return {
      doors: placed(row),
      over: placed(row.map((t) => ({ x: t.x, y: y - 1 }))),
    };
  });
  const gateOf = new Map<Structure, number>();
  gates.forEach((g, i) => {
    for (const t of [...g.doors, ...g.over]) gateOf.set(t, i);
  });

  /** Puts a tile on the map as its state looks. A look without art keeps what was drawn. */
  const stamp = (t: Structure) => {
    const { tile, cells } = t.looks[stateOfHp(t.hp)];
    if (tile !== undefined) map.tiles[keyOf(t.x, t.y)] = tile;
    cells.forEach((flags, d) => {
      const x = 2 * t.x + (d & 1);
      const y = 2 * t.y + (d >> 1);
      setFlags(map, x, y, 0xffffffff, false);
      setFlags(map, x, y, flags, true);
    });
  };
  for (const t of tiles.values()) if (stateOfHp(t.hp)) stamp(t);
  /** Tiles that changed while the battle ran. */
  const changed = new Set<Structure>();

  /**
   * A gate breaks as one piece: its doors share the lowest hit points, the
   * middle of the wall over them follows its ends, and once any of it is
   * destroyed all of it is. (In FUN_00410eb0 only a direct hit is shared;
   * here the shock of a neighbour collapsing is too, so a gate never stands
   * half open.)
   */
  const shareGate = ({ doors, over }: GateTiles) => {
    const all = [...doors, ...over];
    if (all.some((t) => t.hp <= 0)) {
      for (const t of all) t.hp = DESTROYED_HP;
      return;
    }
    const low = Math.min(...doors.map((t) => t.hp));
    for (const t of doors) t.hp = low;
    if (over.length === 3) {
      over[1].hp = Math.min(...over.map((t) => t.hp));
    }
  };

  return {
    state(x, y) {
      const t = at(x, y);
      return t && stateOfHp(t.hp);
    },
    gateAt(x, y) {
      const t = at(x, y);
      return t && gateOf.get(t);
    },
    hit(x, y, damage) {
      const t = at(x, y);
      if (!t || t.hp <= 0) return undefined;
      const before = new Map([...tiles.values()].map((o) => [o, o.hp]));
      t.hp -= damage;
      const destroyed = t.hp <= 0;
      if (destroyed) {
        t.hp = DESTROYED_HP;
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const o = at(x + dx, y + dy);
            if (o?.building === t.building) o.hp = Math.min(o.hp, DAMAGED_HP);
          }
        }
      }
      gates.forEach(shareGate);
      const turned = [...before].flatMap(([o, hp]) =>
        stateOfHp(hp) === stateOfHp(o.hp) ? [] : o
      );
      for (const o of turned) {
        stamp(o);
        changed.add(o);
      }
      if (turned.length) opts.onChange?.();
      return destroyed ? 'destroyed' : 'hit';
    },
    changed: () =>
      [...changed].map((t) => ({
        x: t.x,
        y: t.y,
        index: map.tiles[keyOf(t.x, t.y)],
      })),
    damage() {
      const out: Record<number, 1 | 2> = {};
      opts.buildings.forEach((_, i) => {
        const own = [...tiles.values()].filter((t) => t.building === i);
        const gone = own.filter((t) => t.hp <= 0).length;
        if (gone && gone * 2 >= own.length) out[i] = 2;
        else if (own.some((t) => stateOfHp(t.hp))) out[i] = 1;
      });
      return out;
    },
    save: () =>
      [...tiles.values()]
        .filter((t) => t.hp !== STRUCTURE_HP)
        .map((t) => [t.x, t.y, t.hp]),
  };
}
