import { setFlags } from '~/engine/grid/cell-grid';

import { damageCount, type BuildKind } from '../campaign/construction';
import type { BuildingDamage } from '../campaign/state';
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

/**
 * How much health a tile has left, in whole percent: its hit points over the
 * 255 it starts with, rounded down, and 0 once it is destroyed. The EXE shows
 * no such number; the remake shows it for the part under the cursor.
 */
export const healthPercent = (hp: number): number =>
  hp <= 0 ? 0 : Math.floor((Math.min(hp, STRUCTURE_HP) * 100) / STRUCTURE_HP);

/**
 * How much health a gate's doors have left before the gate breaks, in whole
 * percent. A gate is broken, drawn open and passable, once its doors are
 * damaged (FUN_0040f9c0), at 180 hit points, so the count runs from 255 down
 * to 180 rather than to 0, and each hit shows until it breaks.
 */
export const gateHealthPercent = (hp: number): number =>
  hp <= DAMAGED_HP
    ? 0
    : Math.floor(
        ((Math.min(hp, STRUCTURE_HP) - DAMAGED_HP) * 100) /
          (STRUCTURE_HP - DAMAGED_HP)
      );

/**
 * What a structure tile is part of: a gate (its doors), a lone tower, or the
 * wall of a castle, the wall over a gate included. The towers of a castle
 * count as its wall: BUILDING.MAP marks a stronghold's wall walks like a
 * tower's inside, so the two cannot be told apart.
 */
export type StructurePart = 'gate' | 'tower' | 'wall';

/** The health of the structure on a tile, as the panel shows it. */
export interface StructureHealth {
  part: StructurePart;
  /** Whole percent, see `healthPercent`. */
  percent: number;
}

/** A tile's hit points in a save: county tile x and y, then the hit points. */
export type SavedStructure = [x: number, y: number, hp: number];

/** One wall, tower or gate tile standing (or lying) on the battlefield. */
interface Structure extends StructureTile {
  building: number;
  hp: number;
}

/** The tiles of a gate: its doors, which break as one, and the wall over them. */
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
  /** Health of the structure on a county tile, or undefined where there is none. */
  health(x: number, y: number): StructureHealth | undefined;
  /** Index of the gate a county tile belongs to, or undefined. */
  gateAt(x: number, y: number): number | undefined;
  /**
   * Hits the structure on a county tile (FUN_00410eb0). A tile destroyed
   * shakes the eight around it: the intact ones end up damaged. The whole
   * damage counts for its building, even past what the tile had left, and a
   * hit on a gate is shared (see `strike`). Returns whether it
   * was destroyed, or undefined if nothing stands there.
   */
  hit(x: number, y: number, damage: number): 'hit' | 'destroyed' | undefined;
  /** The tiles whose look changed since the battle started, as they look now. */
  changed(): PlacedTile[];
  /**
   * What is left of each building that was ever hit, for the campaign: its
   * damage counter and its tiles below full hit points. The others are left
   * out.
   */
  damage(): Record<number, BuildingDamage>;
  /** The tiles that lost hit points, for a save. */
  save(): SavedStructure[];
  /** The damage counter of each building that was hit, for a save. */
  counts(): Record<number, number>;
}

export interface StructuresOptions {
  /** The county map with the buildings stamped intact; changed in place. */
  map: CountyMap;
  buildingMap: ArrayBuffer;
  buildings: readonly Building[];
  /** The buildings' gates (`findGates`). */
  gates: readonly Gate[];
  /** What earlier battles left of the buildings (the campaign's damage). */
  damage?: Record<number, BuildingDamage>;
  /** Hit points of a saved battle. */
  resume?: readonly SavedStructure[];
  /** The damage counters of a saved battle. */
  counts?: Record<number, number>;
  /** Called after a hit changed the state of any tile. */
  onChange?: () => void;
}

const keyOf = (x: number, y: number) => x * TILE_GRID + y;
/** Building kind of a lone tower (FUN_00414790). */
const TOWER_KIND = 1;

export function createStructures(opts: StructuresOptions): Structures {
  const { map } = opts;
  const tiles = new Map<number, Structure>();
  const saved = new Map(opts.resume?.map(([x, y, hp]) => [keyOf(x, y), hp]));
  /** Each building's damage counter (the record's +0x27c8), which the hits add to. */
  const count = opts.buildings.map((b, building) => {
    const before = opts.damage?.[building];
    return (
      opts.counts?.[building] ??
      (before ? damageCount(b.kind as BuildKind, b.style, before) : 0)
    );
  });
  opts.buildings.forEach((b, building) => {
    const before = opts.damage?.[building];
    const kept = new Map(before?.tiles.map(([x, y, hp]) => [keyOf(x, y), hp]));
    const start =
      before?.legacy === 2
        ? DESTROYED_HP
        : before?.legacy
          ? DAMAGED_HP
          : STRUCTURE_HP;
    for (const t of structureTiles(opts.buildingMap, b)) {
      const key = keyOf(t.x, t.y);
      const hp = saved.get(key) ?? kept.get(key) ?? start;
      tiles.set(key, { ...t, building, hp });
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
   * The shock of a collapse, shared over a gate: its doors take the lowest
   * hit points and fall as one, and the middle of the wall over them follows
   * its ends. The EXE shares only a direct hit (`strike`); here the shock is
   * shared too, so a gate never stands half open. Like the shock itself,
   * this adds nothing to the damage counter.
   */
  const shareGate = ({ doors, over }: GateTiles) => {
    const low = Math.min(...doors.map((t) => t.hp));
    for (const t of doors) t.hp = low <= 0 ? DESTROYED_HP : low;
    if (over.length === 3) {
      over[1].hp = Math.min(...over.map((t) => t.hp));
    }
  };

  /**
   * One hit on a standing tile (FUN_00410eb0): its whole damage counts for
   * the building, and a tile destroyed shakes the eight around it. On a gate,
   * a hit on an end of the wall over the doors strikes its middle too, for
   * what the middle has more than the end (a hit of its own, which counts),
   * and a hit on a door gives all the doors its hit points, without counting.
   * The EXE then brings all six tiles down once any of them is destroyed;
   * here the doors and the wall over them fall apart from each other, so a
   * broken gate can keep its arch and a gate its doors under a broken arch.
   * Returns whether the tile was destroyed.
   */
  const strike = (t: Structure, damage: number): boolean => {
    count[t.building] += damage;
    t.hp -= damage;
    const destroyed = t.hp <= 0;
    if (destroyed) {
      t.hp = DESTROYED_HP;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const o = at(t.x + dx, t.y + dy);
          if (o?.building === t.building) o.hp = Math.min(o.hp, DAMAGED_HP);
        }
      }
    }
    const gate = gateOf.get(t);
    if (gate === undefined) return destroyed;
    const { doors, over } = gates[gate];
    if (over.length === 3 && (t === over[0] || t === over[2])) {
      const middle = over[1];
      if (middle.hp > 0 && t.hp < middle.hp) strike(middle, middle.hp - t.hp);
    }
    if (doors.includes(t)) for (const d of doors) d.hp = t.hp;
    return destroyed;
  };

  return {
    state(x, y) {
      const t = at(x, y);
      return t && stateOfHp(t.hp);
    },
    health(x, y) {
      const t = at(x, y);
      if (!t) return undefined;
      const gate = gateOf.get(t);
      const door = gate !== undefined && gates[gate].doors.includes(t);
      const part: StructurePart = door
        ? 'gate'
        : opts.buildings[t.building].kind === TOWER_KIND
          ? 'tower'
          : 'wall';
      return {
        part,
        percent: door ? gateHealthPercent(t.hp) : healthPercent(t.hp),
      };
    },
    gateAt(x, y) {
      const t = at(x, y);
      return t && gateOf.get(t);
    },
    hit(x, y, damage) {
      const t = at(x, y);
      if (!t || t.hp <= 0) return undefined;
      const before = new Map([...tiles.values()].map((o) => [o, o.hp]));
      const destroyed = strike(t, damage);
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
      const hit = [...tiles.values()].filter((t) => t.hp !== STRUCTURE_HP);
      const out: Record<number, BuildingDamage> = {};
      count.forEach((total, i) => {
        if (!total) return;
        out[i] = {
          total,
          tiles: hit
            .filter((t) => t.building === i)
            .map((t) => [t.x, t.y, t.hp]),
        };
      });
      return out;
    },
    save: () =>
      [...tiles.values()]
        .filter((t) => t.hp !== STRUCTURE_HP)
        .map((t) => [t.x, t.y, t.hp]),
    counts: () =>
      Object.fromEntries(count.flatMap((n, i) => (n ? [[i, n]] : []))),
  };
}
