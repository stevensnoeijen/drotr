import type { OpenGround } from '~/engine/grid/open-ground';
import type { Point } from '~/engine/grid/pathfinding';

import type { Army, UnitPosition } from '../campaign/state';
import { BATTLE_KINDS, type Building, type Kind } from '../data/gamedata';
import type { CountyMap } from '../formats/map';
import { freeCellNear } from './deploy';
import { footprint } from './unit-rules';

/** Where one unit starts the battle. */
export interface Placement {
  kind: Kind;
  side: 0 | 1;
  /** Top-left cell of the unit's footprint. */
  cell: Point;
  /** Holds its post (a tower garrison). */
  hold: boolean;
  /** Starting stance, when it is not the default. */
  mind?: 'coward' | 'normal' | 'berserk';
}

/**
 * The middle of one side's army, as a cell, for the camera to start on.
 * Units holding a post (tower crossbowmen) are left out unless the side has
 * nothing else; returns undefined when the side has no units at all.
 */
export function armyCentre(
  placements: readonly Placement[],
  side: 0 | 1
): Point | undefined {
  const own = placements.filter((p) => p.side === side);
  const free = own.filter((p) => !p.hold);
  const units = free.length > 0 ? free : own;
  if (units.length === 0) return undefined;
  const sum = units.reduce(
    (a, p) => ({ x: a.x + p.cell.x, y: a.y + p.cell.y }),
    { x: 0, y: 0 }
  );
  return {
    x: Math.round(sum.x / units.length),
    y: Math.round(sum.y / units.length),
  };
}

/** The ground armies are placed on, and the cells already taken (keys "x,y"). */
export interface Field {
  map: CountyMap;
  ground: OpenGround;
  taken: Set<string>;
}

/** Marks the `size` x `size` cells from `cell` as taken. */
function take(field: Field, cell: Point, size: number) {
  for (let dx = 0; dx < size; dx++) {
    for (let dy = 0; dy < size; dy++) {
      field.taken.add(`${cell.x + dx},${cell.y + dy}`);
    }
  }
}

/** County whose opening battle is fixed in the EXE: Fagaras. */
const FAGARAS = 3;

/**
 * Places an army around cell `at`: rows of 8 on the main open ground, or
 * rows of 3 anywhere for a garrison that holds its post. Each unit's target
 * steps by its own footprint (1 cell, or 2 for knights and siege engines), so
 * neighbours stand side by side with no gap; a row is as tall as its tallest
 * unit. Each unit then takes the nearest free cells for its footprint; a unit
 * with no room left is not placed.
 */
export function placeArmy(
  field: Field,
  army: Army,
  side: 0 | 1,
  at: Point,
  hold = false
): Placement[] {
  const out: Placement[] = [];
  const w = hold ? 3 : 8;
  let inRow = 0;
  let col = 0;
  let rowY = 0;
  let rowH = 1;
  for (const kind of BATTLE_KINDS) {
    for (let n = 0; n < (army[kind] ?? 0); n++) {
      const size = footprint(kind);
      if (inRow === w) {
        inRow = 0;
        col = 0;
        rowY += rowH;
        rowH = 1;
      }
      const cell = freeCellNear(
        field.map,
        hold ? null : field.ground.onMain,
        at.x - Math.floor(w / 2) + col,
        at.y + rowY,
        field.taken,
        size
      );
      inRow++;
      col += size;
      rowH = Math.max(rowH, size);
      if (!cell) continue;
      take(field, cell, size);
      out.push({ kind, side, cell, hold });
    }
  }
  return out;
}

export interface Stronghold {
  county: number;
  /** The county's buildings; kind 0 and 1 are towers. */
  buildings: Building[];
  /** The county's garrison camp spots, in cells. */
  camps: [number, number][];
  /** Where the rest of the defenders hold, in cells. */
  defendAt: Point;
}

/**
 * Places a defending army. Garrisons man towers (FUN_0041a110 ->
 * FUN_004175d0 -> FUN_00417180): kind-1 towers get crossbowmen at building
 * cell (x*2+3, y*2+3), kind-0 towers sword/crossbow groups at
 * (x*2+2, y*2+3); they hold their post. Fagaras is the EXE's fixed opening
 * (5 crossbowmen in building 3); elsewhere one or two random towers get a
 * group of 5 (design choice). About 40% of the rest wait at the county's
 * camp spots (FUN_0041a110 / FUN_00414db0), split evenly, and the others
 * hold the castle.
 */
export function garrisonArmy(
  field: Field,
  hold: Stronghold,
  army: Army,
  side: 0 | 1,
  rand: () => number = Math.random
): Placement[] {
  const out: Placement[] = [];
  const towers = hold.buildings
    .map((b, idx) => ({ b, idx }))
    .filter(({ b }) => b.kind === 0 || b.kind === 1);
  const picked =
    hold.county === FAGARAS
      ? towers.filter(({ idx }) => idx === 3)
      : towers.sort(() => rand() - 0.5).slice(0, 1 + Math.floor(rand() * 2));
  const rest: Army = { ...army };
  for (const { b } of picked) {
    const xbow = Math.min(5, rest[1] ?? 0);
    const sword = b.kind === 0 ? Math.min(5 - xbow, rest[0] ?? 0) : 0;
    if (!xbow && !sword) continue;
    rest[1] = (rest[1] ?? 0) - xbow;
    rest[0] = (rest[0] ?? 0) - sword;
    out.push(
      ...placeArmy(
        field,
        { 1: xbow, 0: sword },
        side,
        { x: b.x * 2 + (b.kind === 1 ? 3 : 2), y: b.y * 2 + 3 },
        true
      )
    );
  }
  const camps = hold.camps.map(([x, y]) => field.ground.near({ x, y }));
  if (camps.length && hold.county !== FAGARAS) {
    const part: Army = Object.fromEntries(
      BATTLE_KINDS.map((k) => [
        k,
        Math.floor(((rest[k] ?? 0) * 0.4) / camps.length),
      ])
    );
    for (const at of camps) {
      out.push(...placeArmy(field, part, side, at));
      for (const k of BATTLE_KINDS) rest[k] = (rest[k] ?? 0) - (part[k] ?? 0);
    }
  }
  out.push(...placeArmy(field, rest, side, hold.defendAt));
  return out;
}

/**
 * Places our army in a county of ours. The EXE keeps every unit of a county with the cell it stood on when the last
 * battle there ended (FUN_00448cbd drops the dead, the saves keep the rest), and the next battle starts each unit
 * there, or on the nearest free cell when that one is blocked or taken (FUN_0044a4e0 -> FUN_0044aa90 / FUN_0044abc0).
 * Our army counts units per kind, so here each unit of a kind takes the next kept place of that kind, and the places
 * beyond the army's count, of units that fell or left since, stay empty (design). The units left over, trained or
 * arrived since, join at the castle, where the EXE also puts a unit joining a county of ours (FUN_004415b1, a
 * courtyard). With no kept place used at all the whole army is placed as a garrison (`garrisonArmy`).
 */
export function placeDefenders(
  field: Field,
  hold: Stronghold,
  army: Army,
  kept: readonly UnitPosition[] | undefined,
  side: 0 | 1,
  rand: () => number = Math.random
): Placement[] {
  const left: Army = { ...army };
  const out: Placement[] = [];
  for (const p of kept ?? []) {
    if ((left[p.kind] ?? 0) <= 0) continue;
    const size = footprint(p.kind);
    const cell = freeCellNear(field.map, null, p.x, p.y, field.taken, size);
    if (!cell) continue;
    left[p.kind] = left[p.kind]! - 1;
    take(field, cell, size);
    out.push({
      kind: p.kind,
      side,
      cell,
      hold: !!p.hold,
      ...(p.mind && { mind: p.mind }),
    });
  }
  if (!out.length) return garrisonArmy(field, hold, army, side, rand);
  return [...out, ...placeArmy(field, left, side, hold.defendAt)];
}
