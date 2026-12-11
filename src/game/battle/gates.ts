import type { World } from 'miniplex';

import { setFlags } from '~/engine/grid/cell-grid';
import { findPath, type Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';

import {
  CELL_BLOCKED,
  CELL_GRID,
  CELL_PX,
  GATE_OPEN_BROKEN_TILES,
  GATE_SHUT_BROKEN_TILES,
  GATE_SHUT_TILE,
  type CountyMap,
  type Gate,
  type PlacedTile,
} from '../formats/map';
import type { BattleEntity } from './entity';
import type { StructureState } from './structures';
import { doorwayOn, passableOn } from './terrain';

/** A castle gate on the battlefield. */
export interface BattleGate extends Gate {
  /** Its doors stand open. */
  open: boolean;
  /** How its structure holds up; once damaged the way is free, doors open or not. */
  readonly state: StructureState;
}

/** Whether a gate bars the way: intact, with its doors shut. */
export const isShut = (g: BattleGate): boolean => !g.open && g.state === 0;

/** The red arrows shown over a gate a click would open or shut. */
export type GateHover = 'open' | 'close';

/**
 * The tiles drawn over a gate, its 3x2 block: shut or open while intact, and
 * broken that way once damaged or destroyed (FUN_0040f9c0, FUN_004101d0). A
 * gate the EXE has no site for shows only its open doorway, with the broken
 * gate of BUILDING.MAP variant 1: the map's own tiles show the rest.
 */
export const drawnGateTiles = (g: BattleGate): PlacedTile[] => {
  if (!g.shutTiles || !g.openTiles) {
    return g.open && g.state === 0 ? g.tiles : [];
  }
  const tiles = g.open ? g.openTiles : g.shutTiles;
  if (g.state === 0) return tiles;
  const floor = g.shutTiles[0].index === GATE_SHUT_TILE ? 0 : 1;
  const broken = g.open
    ? GATE_OPEN_BROKEN_TILES[floor][g.state - 1]
    : GATE_SHUT_BROKEN_TILES[g.state - 1] + 3 * floor;
  const shift = broken - tiles[0].index;
  return tiles.map((t) => ({ ...t, index: t.index + shift }));
};

/** Centre of a gate, in cells. */
export const gateCentre = (g: Gate): Point => ({
  x: g.cells.reduce((a, c) => a + c.x, 0) / g.cells.length,
  y: g.cells.reduce((a, c) => a + c.y, 0) / g.cells.length,
});

const cellOfPx = (p: Point) => ({
  x: Math.floor(p.x / CELL_PX),
  y: Math.floor(p.y / CELL_PX),
});

/**
 * Castle gates (help text: "Open your gates by deselecting all and click on
 * the gate."). The castle belongs to the defenders. Shut gates are wall cells;
 * open ones are cleared. Our own gate toggles while it is intact; a broken one
 * (see `Structures`) leaves the way free for good.
 */
export interface Gates {
  readonly list: readonly BattleGate[];
  /** The side whose castle it is. */
  readonly owner: 0 | 1;
  /** Opens or shuts gate `i`, unless it is broken; units walking somewhere plan their path again. */
  set(i: number, open: boolean): void;
  /** The gate whose cells lie near a world pixel, or -1. */
  at(p: Point): number;
  /** A path for a unit to the near side of a shut gate: the closest open cell around it that it can reach. */
  pathTo(u: BattleEntity, i: number): Point[] | undefined;
  /** Whether a living unit stands in gate `i`'s gateway. */
  occupied(i: number): boolean;
  /**
   * The arrows to show over a world pixel (FUN_00451fd0): with nothing
   * selected, over our own unbroken gate, the open arrows while it is shut
   * and the close arrows while it is open.
   */
  hover(p: Point, selected: readonly BattleEntity[]): GateHover | null;
  /**
   * A left click on the map with `selected` units: with nothing selected our
   * own intact gate opens or shuts, unless a unit stands in its gateway.
   * Returns whether it did.
   */
  click(p: Point, selected: readonly BattleEntity[]): boolean;
  /** Which gates have their doors open, for saves. */
  opened(): boolean[];
}

export interface GatesOptions {
  map: CountyMap;
  world: World<BattleEntity>;
  /** The gates of the county's buildings. */
  found: Gate[];
  /** How the structure of a gate holds up now. */
  stateOf: (g: Gate) => StructureState;
  owner: 0 | 1;
  /** Gates a saved battle had open. */
  resumeOpen?: boolean[];
  /**
   * Called after a gate opened or shut (to redraw it and play its sound).
   * Not called for the gates opened while they are created: draw those once
   * `createGates` returns.
   */
  onChange?: (i: number) => void;
}

/** Units walking somewhere plan their path again, e.g. after the ground changed. */
export function replan(world: World<BattleEntity>): void {
  for (const u of world.with('position', 'unit')) if (u.path) u.repathIn = 0;
}

export function createGates(opts: GatesOptions): Gates {
  const { map, world, owner, onChange } = opts;
  const passable = passableOn(map);
  const doorway = doorwayOn(map);
  const list = opts.found.map((g): BattleGate => ({
    ...g,
    open: false,
    get state() {
      return opts.stateOf(g);
    },
  }));

  let ready = false;
  const set = (i: number, open: boolean) => {
    const g = list[i];
    if (g.open === open || g.state) return;
    g.open = open;
    for (const c of g.cells) setFlags(map, c.x, c.y, CELL_BLOCKED, !open);
    if (!ready) return;
    onChange?.(i);
    replan(world);
  };

  const pathTo = (u: BattleEntity, i: number) => {
    const c = gateCentre(list[i]);
    const from = cellOfPx(u.position!);
    const cands: Point[] = [];
    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        const x = Math.round(c.x) + dx;
        const y = Math.round(c.y) + dy;
        if (passable(x, y)) cands.push({ x, y });
      }
    }
    cands.sort(
      (a, b) =>
        Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y)
    );
    for (const g of cands) {
      const path = findPath(passable, CELL_GRID, from, g, 20000, doorway);
      if (path) return path;
    }
    return undefined;
  };

  const at = (p: Point) =>
    list.findIndex((g) =>
      g.cells.some(
        (c) =>
          Math.abs(c.x * CELL_PX + CELL_PX / 2 - p.x) <= 24 &&
          Math.abs(c.y * CELL_PX + CELL_PX / 2 - p.y) <= 24
      )
    );

  const occupied = (i: number) => {
    for (const u of world.with('position', 'unit')) {
      if (!alive(u)) continue;
      const c = cellOfPx(u.position);
      if (list[i].cells.some((g) => g.x === c.x && g.y === c.y)) return true;
    }
    return false;
  };

  /** Our own gate under `p` that a click can open or shut, or -1. */
  const toggleable = (p: Point, selected: readonly BattleEntity[]) => {
    if (owner !== 0 || selected.length) return -1;
    const i = at(p);
    return i >= 0 && !list[i].state ? i : -1;
  };

  // The gates a saved battle had open. A save that counted the gates
  // differently says nothing about these.
  if (opts.resumeOpen?.length === list.length) {
    opts.resumeOpen.forEach((o, i) => {
      if (!o) return;
      // Broken since it was opened: only how the doors hang is left of it.
      if (list[i].state) list[i].open = true;
      else set(i, true);
    });
  }
  ready = true;

  return {
    list,
    owner,
    set,
    at,
    pathTo,
    occupied,
    hover(p, selected) {
      const i = toggleable(p, selected);
      if (i < 0) return null;
      return list[i].open ? 'close' : 'open';
    },
    click(p, selected) {
      // Both toggle routines (0x4109f0, 0x410ac0) scan the gateway's cells
      // and do nothing, not even the sound, while a unit stands in it.
      const i = toggleable(p, selected);
      if (i < 0 || occupied(i)) return false;
      set(i, !list[i].open);
      return true;
    },
    opened: () => list.map((g) => g.open),
  };
}
