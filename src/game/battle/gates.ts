import type { World } from 'miniplex';

import { setFlags } from '~/engine/grid/cell-grid';
import { findPath, type Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';

import {
  CELL_BLOCKED,
  CELL_GRID,
  CELL_PX,
  type CountyMap,
  type Gate,
  type PlacedTile,
} from '../formats/map';
import type { BattleEntity } from './entity';
import { doorwayOn, passableOn } from './terrain';

/** A castle gate on the battlefield. */
export interface BattleGate extends Gate {
  open: boolean;
  /** Broken down: it stays open, and the castle counts as damaged after the battle. */
  broken: boolean;
  /** Unit-seconds the attackers spent battering it without a juggernaut. */
  batter: number;
}

/** Why a gate opened or shut. */
export type GateCause = 'setup' | 'click' | 'ram' | 'batter';

/** The red arrows shown over a gate a click would open or shut. */
export type GateHover = 'open' | 'close';

/** Seconds between the enemy siege orders. */
const SIEGE_SECONDS = 2;
/**
 * Unit-seconds of battering at our gate that break it without a juggernaut
 * (design choice).
 */
export const BATTER_SECONDS = 40;

/**
 * The tiles drawn over a gate: the EXE's intact gate shut or open, or once
 * broken (and for a gate the EXE has no site for, when open) the broken
 * gate of BUILDING.MAP variant 1. Nothing over a shut gate without a site:
 * the map's own tiles show it.
 */
export const drawnGateTiles = (g: BattleGate): PlacedTile[] =>
  g.broken ? g.tiles : g.open ? (g.openTiles ?? g.tiles) : (g.shutTiles ?? []);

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
 * the gate. Open enemy gates by selecting a juggernaut and click on the
 * gate."). The castle belongs to the defenders. Shut gates are wall cells;
 * open ones are cleared (and drawn with the BUILDING.MAP variant-1 tiles by
 * the caller). Our own gate toggles; a broken enemy gate stays open.
 */
export interface Gates {
  readonly list: readonly BattleGate[];
  /** The side whose castle it is. */
  readonly owner: 0 | 1;
  /** Opens or shuts gate `i`; units walking somewhere plan their path again. */
  set(i: number, open: boolean, cause: GateCause): void;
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
   * own unbroken gate opens or shuts, unless a unit stands in its gateway;
   * selected juggernauts go and break an enemy one.
   */
  click(p: Point, selected: BattleEntity[]): 'toggled' | 'rammed' | null;
  /** Which gates are open, for saves. */
  opened(): boolean[];
}

export interface GatesOptions {
  map: CountyMap;
  world: World<BattleEntity>;
  /** The gates of the county's buildings. */
  found: Gate[];
  /** The buildings' state before the battle: 1 damaged (its gate stands open), 2 ruined (no gate). */
  damage: Record<number, 1 | 2>;
  owner: 0 | 1;
  /** Gates a saved battle had open. */
  resumeOpen?: boolean[];
  /**
   * Called after a gate opened or shut (to redraw it and play its sound).
   * Not called for the gates opened while they are created: draw those once
   * `createGates` returns.
   */
  onChange?: (i: number, cause: GateCause) => void;
}

export function createGates(opts: GatesOptions): Gates {
  const { map, world, owner, onChange } = opts;
  const passable = passableOn(map);
  const doorway = doorwayOn(map);
  const list: BattleGate[] = opts.found
    .filter((g) => (opts.damage[g.building] ?? 0) < 2)
    .map((g) => ({ ...g, open: false, broken: false, batter: 0 }));

  let ready = false;
  const set = (i: number, open: boolean, cause: GateCause) => {
    const g = list[i];
    if (g.open === open) return;
    g.open = open;
    for (const c of g.cells) setFlags(map, c.x, c.y, CELL_BLOCKED, !open);
    if (ready) onChange?.(i, cause);
    for (const u of world.with('position', 'unit')) if (u.path) u.repathIn = 0;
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
    return i >= 0 && !list[i].broken ? i : -1;
  };

  // A damaged castle's gate stands open; so do the gates a saved battle had open.
  list.forEach((g, i) => {
    if (opts.damage[g.building]) {
      g.broken = true;
      set(i, true, 'setup');
    }
  });
  // A save that counted the gates differently says nothing about these.
  if (opts.resumeOpen?.length === list.length) {
    opts.resumeOpen.forEach((o, i) => {
      if (o) set(i, true, 'setup');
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
      if (owner === 0) {
        // Both toggle routines (0x4109f0, 0x410ac0) scan the gateway's cells
        // and do nothing, not even the sound, while a unit stands in it.
        const i = toggleable(p, selected);
        if (i < 0 || occupied(i)) return null;
        set(i, !list[i].open, 'click');
        return 'toggled';
      }
      const i = at(p);
      if (i < 0) return null;
      const rams = selected.filter((u) => u.kind === 5);
      if (!rams.length || list[i].open) return null;
      for (const u of rams) {
        u.ram = i;
        u.target = undefined;
        u.hold = false;
        u.patrol = undefined;
        u.flee = undefined;
        u.forcedMove = true;
        u.path = pathTo(u, i);
      }
      return 'rammed';
    },
    opened: () => list.map((g) => g.open),
  };
}

/**
 * Breaking gates. A juggernaut sent at an enemy gate breaks it on arrival;
 * without one, enemies standing at our gate batter it down slowly. Once a
 * gate is open its juggernauts stand down.
 */
export function gateSystem(
  world: World<BattleEntity>,
  dt: number,
  gates: Gates
): void {
  gates.list.forEach((g, i) => {
    if (g.open) return;
    const c = gateCentre(g);
    for (const u of world.with('position', 'unit')) {
      if (!alive(u) || u.unit.side === gates.owner) continue;
      const d = Math.hypot(
        u.position.x / CELL_PX - c.x,
        u.position.y / CELL_PX - c.y
      );
      if (u.ram === i && d < 4.5) {
        // A 2x2 juggernaut stands with its centre a few cells off the wall.
        g.broken = true;
        gates.set(i, true, 'ram');
      } else if (
        gates.owner === 0 &&
        d < 3 &&
        (g.batter += dt) > BATTER_SECONDS
      ) {
        g.broken = true;
        gates.set(i, true, 'batter');
      }
    }
    if (g.open) {
      for (const u of world.with('unit')) {
        if (u.ram === i) {
          u.ram = undefined;
          u.forcedMove = false;
          u.path = undefined;
        }
      }
    }
  });
}

/**
 * The enemy's siege of our castle: every two seconds, attackers with nothing
 * to fight march on our nearest shut gate (design: the EXE's siege AI is not
 * recovered). Returns the system, which keeps its own timer.
 */
export function createSiegeSystem(gates: Gates) {
  let wait = SIEGE_SECONDS;
  return (world: World<BattleEntity>, dt: number): void => {
    if (gates.owner !== 0 || (wait -= dt) > 0) return;
    wait = SIEGE_SECONDS;
    const shut = gates.list.map((_, i) => i).filter((i) => !gates.list[i].open);
    if (!shut.length) return;
    for (const u of world.with('position', 'unit')) {
      if (
        u.unit.side !== 1 ||
        !alive(u) ||
        u.target ||
        u.path?.length ||
        u.flee
      ) {
        continue;
      }
      const distTo = (i: number) => {
        const c = gateCentre(gates.list[i]);
        return Math.hypot(
          c.x * CELL_PX - u.position.x,
          c.y * CELL_PX - u.position.y
        );
      };
      const i = shut.reduce((a, b) => (distTo(a) <= distTo(b) ? a : b));
      const c = gateCentre(gates.list[i]);
      if (
        Math.hypot(u.position.x / CELL_PX - c.x, u.position.y / CELL_PX - c.y) <
        4
      ) {
        continue;
      }
      u.path = gates.pathTo(u, i);
    }
  };
}

/** Buildings whose gate was broken, with the state they are left in (at least damaged). */
export function brokenBuildings(
  gates: Gates,
  damage: Record<number, 1 | 2>
): Record<number, 1 | 2> {
  const broken: Record<number, 1 | 2> = {};
  for (const g of gates.list) {
    if (g.broken) {
      broken[g.building] = Math.max(damage[g.building] ?? 0, 1) as 1 | 2;
    }
  }
  return broken;
}
