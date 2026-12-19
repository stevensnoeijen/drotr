import type { Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';

import type { Kind } from '../data/gamedata';
import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';

/** The unit kind each "select all ..." letter picks (CTRL + the letter), in the order of the help text. */
export const SELECT_KEYS: Record<string, Kind> = {
  s: 0, // swordsmen
  c: 1, // crossbowmen
  k: 3, // knights
  j: 5, // juggernauts
  t: 6, // catapults
  n: 7, // cannons
};

/** A rectangle of map cells, edges excluded. */
export interface CellArea {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * What the "visible" hotkeys count as on screen: the cells strictly between
 * 2 before and 26 after the camera's cell, about 28 x 28 cells.
 */
export function visibleArea(camera: Point): CellArea {
  return {
    x0: camera.x - 2,
    y0: camera.y - 2,
    x1: camera.x + 26,
    y1: camera.y + 26,
  };
}

const inArea = (u: BattleEntity, a: CellArea): boolean => {
  const x = Math.floor(u.position!.x / CELL_PX);
  const y = Math.floor(u.position!.y / CELL_PX);
  return x > a.x0 && x < a.x1 && y > a.y0 && y < a.y1;
};

/** Our own living units, the ones the player can select. */
export const soldiers = (units: Iterable<BattleEntity>): BattleEntity[] =>
  [...units].filter((u) => u.position && u.unit?.side === 0 && alive(u));

/** Replaces the selection with exactly `picked`, and returns it. */
function setSelection(
  all: Iterable<BattleEntity>,
  picked: readonly BattleEntity[]
): BattleEntity[] {
  const set = new Set(picked);
  for (const u of all) u.selected = set.has(u);
  return [...picked];
}

/**
 * CTRL + letter / CTRL + SHIFT + letter: selects all our units of `kind`,
 * only those inside `area` or, with no area, anywhere on the map.
 */
export function selectKind(
  units: Iterable<BattleEntity>,
  kind: Kind,
  area?: CellArea
): BattleEntity[] {
  const all = [...units];
  return setSelection(
    all,
    soldiers(all).filter((u) => u.kind === kind && (!area || inArea(u, area)))
  );
}

/**
 * CTRL + A (no `area`, 0x44e086 in FUN_0044ba30) / CTRL + V (the visible
 * area, 0x44e104): adds our living units there to the selection, deselecting
 * nothing.
 */
export function addToSelection(
  units: Iterable<BattleEntity>,
  area?: CellArea
): void {
  for (const u of soldiers(units)) {
    if (!area || inArea(u, area)) u.selected = true;
  }
}

/** CTRL + BACKSPACE: selects what was not selected, deselects what was. */
export function invertSelection(units: Iterable<BattleEntity>): BattleEntity[] {
  const all = [...units];
  return setSelection(
    all,
    soldiers(all).filter((u) => !u.selected)
  );
}

/**
 * The soldier before (-1) or after (+1) `from` in a fixed order, wrapping
 * round (CTRL + LEFT/RIGHT/UP/DOWN). `from` is the soldier last visited; with
 * none (or a dead one) the walk starts at the first (or the last going back).
 */
export function stepSoldier(
  units: Iterable<BattleEntity>,
  from: BattleEntity | undefined,
  dir: 1 | -1
): BattleEntity | undefined {
  const list = soldiers(units);
  if (!list.length) return undefined;
  const i = from ? list.indexOf(from) : -1;
  if (i < 0) return dir === 1 ? list[0] : list[list.length - 1];
  return list[(i + dir + list.length) % list.length];
}

/** The centre of some units, in world pixels. */
export function centreOf(units: readonly BattleEntity[]): Point | undefined {
  if (!units.length) return undefined;
  return {
    x: units.reduce((s, u) => s + u.position!.x, 0) / units.length,
    y: units.reduce((s, u) => s + u.position!.y, 0) / units.length,
  };
}

/** Number keys 0..9 as control groups: CTRL + n assigns, SHIFT + n adds, n recalls. */
export class ControlGroups {
  private readonly groups = new Map<number, Set<BattleEntity>>();

  /** Makes the selected units group `n`. */
  assign(n: number, selected: readonly BattleEntity[]): void {
    this.groups.set(n, new Set(selected));
  }

  /** Adds the selected units to group `n`. */
  add(n: number, selected: readonly BattleEntity[]): void {
    const g = this.groups.get(n) ?? new Set();
    for (const u of selected) g.add(u);
    this.groups.set(n, g);
  }

  /**
   * Selects the living members of group `n` (the dead drop out of it). A
   * group that was never assigned, or has no one left, leaves the selection
   * as it is.
   */
  recall(units: Iterable<BattleEntity>, n: number): BattleEntity[] {
    const all = [...units];
    const g = this.groups.get(n);
    if (g) for (const u of g) if (!alive(u)) g.delete(u);
    if (!g?.size) return soldiers(all).filter((u) => u.selected);
    return setSelection(
      all,
      soldiers(all).filter((u) => g.has(u))
    );
  }
}

/** CTRL + F2..F8 save a map position, F2..F8 recall it. */
export class MapPositions {
  private readonly saved = new Map<number, Point>();
  save(n: number, at: Point): void {
    this.saved.set(n, { ...at });
  }
  recall(n: number): Point | undefined {
    return this.saved.get(n);
  }
}
