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

/** The cells a world rectangle covers, in part or whole: what is really on the screen, whatever its size. */
export function cellsUnder(view: {
  x: number;
  y: number;
  width: number;
  height: number;
}): CellArea {
  return {
    x0: Math.floor(view.x / CELL_PX) - 1,
    y0: Math.floor(view.y / CELL_PX) - 1,
    x1: Math.ceil((view.x + view.width) / CELL_PX),
    y1: Math.ceil((view.y + view.height) / CELL_PX),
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
 * Adds our living units inside `area` (or anywhere), of `kind` (or any), to
 * the selection, deselecting nothing: CTRL + A (no area, 0x44e086 in
 * FUN_0044ba30), CTRL + V (the visible area, 0x44e104) and CTRL + letter (one
 * kind, from 0x44e237; with Shift no area).
 */
export function addToSelection(
  units: Iterable<BattleEntity>,
  area?: CellArea,
  kind?: Kind
): void {
  for (const u of soldiers(units)) {
    if (kind !== undefined && u.kind !== kind) continue;
    if (!area || inArea(u, area)) u.selected = true;
  }
}

/**
 * CTRL + BACKSPACE: flips our living units inside `area` (0x44dc7c in
 * FUN_0044ba30) or, with no area (Shift, 0x44dbfe), all of them. Units outside
 * the area keep their state.
 */
export function invertSelection(
  units: Iterable<BattleEntity>,
  area?: CellArea
): void {
  for (const u of soldiers(units)) {
    if (!area || inArea(u, area)) u.selected = !u.selected;
  }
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

/** A control group as the panel shows it. */
export interface GroupInfo {
  /** Living members. */
  count: number;
  /** The selection is exactly this group. */
  active: boolean;
}

/** Number keys 0..9 as control groups: CTRL + n assigns, SHIFT + n adds the group to the selection, n recalls. */
export class ControlGroups {
  private readonly groups = new Map<number, Set<BattleEntity>>();

  /** Makes the selected units group `n`. */
  assign(n: number, selected: readonly BattleEntity[]): void {
    this.groups.set(n, new Set(selected));
  }

  /**
   * SHIFT + n: adds the living members of group `n` to the selection, leaving
   * the group as it is (0x44df43 in FUN_0044ba30).
   */
  addToSelection(units: Iterable<BattleEntity>, n: number): void {
    const g = this.living(n);
    for (const u of soldiers(units)) if (g?.has(u)) u.selected = true;
  }

  /**
   * Selects the living members of group `n` (the dead drop out of it). A
   * group that was never assigned, or has no one left, leaves the selection
   * as it is.
   */
  recall(units: Iterable<BattleEntity>, n: number): BattleEntity[] {
    const all = [...units];
    const g = this.living(n);
    if (!g?.size) return soldiers(all).filter((u) => u.selected);
    return setSelection(
      all,
      soldiers(all).filter((u) => g.has(u))
    );
  }

  /**
   * What the battle panel shows of group `n`: its living members, and whether
   * the selection is exactly them (an empty group is never active).
   */
  info(units: Iterable<BattleEntity>, n: number): GroupInfo {
    const g = this.living(n);
    const count = g?.size ?? 0;
    if (!g || !count) return { count: 0, active: false };
    const chosen = soldiers(units).filter((u) => u.selected);
    return {
      count,
      active: chosen.length === count && chosen.every((u) => g.has(u)),
    };
  }

  /** Group `n` with its dead dropped. */
  private living(n: number): Set<BattleEntity> | undefined {
    const g = this.groups.get(n);
    if (g) for (const u of g) if (!alive(u)) g.delete(u);
    return g;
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
