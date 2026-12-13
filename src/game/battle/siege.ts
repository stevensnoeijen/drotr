import type { World } from 'miniplex';

import type { Passable, Point } from '~/engine/grid/pathfinding';
import { alive } from '~/engine/units/entity';
import { cellOf, type UnitRules } from '~/engine/units/rules';
import { canReachStructure } from '~/engine/units/strike';
import type { UnitEvent } from '~/engine/units/systems';

import { CELL_PX, TILE_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { gateCentre, isShut, type BattleGate, type Gates } from './gates';
import type { Structures } from './structures';
import { isSiegeEquipment, STRIKE_RULES } from './unit-rules';

/** What became of a structure a shot or a ram landed on. */
export interface StructureHit {
  /** World pixel it landed on. */
  x: number;
  y: number;
  destroyed: boolean;
  /** A juggernaut's blow, and the gate it hit is no longer intact. */
  gateBroken: boolean;
}

/**
 * Siege equipment against the walls, towers and gates of the castle's
 * owner. Nobody else can attack those (order byte 0x0b is only given to
 * types 5 to 7, FUN_00459c80). The owner's own siege equipment can attack
 * them too, but only when the order is `forced` (the Attack mode, or Ctrl
 * held). Design: the EXE's plain order already takes any wall, its own
 * included (FUN_0044ba30 does not look at who owns it).
 */
export interface Siege {
  /**
   * Whether a unit can attack the structure on a cell: siege equipment, at
   * an enemy structure that still stands, or its own side's when `forced`.
   * For a juggernaut a gate must bar the way: it stops once it is through.
   */
  canStrike(u: BattleEntity, cell: Point, forced?: boolean): boolean;
  /** The cell of a structure under a world pixel that one of `units` can attack. */
  aimAt(
    p: Point,
    units: readonly BattleEntity[],
    forced?: boolean
  ): Point | undefined;
  /**
   * Orders those of `units` that can at the structure on a cell; the others
   * carry on. A juggernaut that cannot get to it takes the first gate
   * in its way instead. Returns whether any unit took the order.
   */
  order(units: readonly BattleEntity[], cell: Point, forced?: boolean): boolean;
  /** Does the damage of the shots that landed, then takes the order from units with nothing left to attack. */
  land(events: readonly UnitEvent[]): StructureHit[];
}

export interface SiegeOptions {
  world: World<BattleEntity>;
  rules: UnitRules;
  structures: Structures;
  gates: Gates;
  passable: Passable;
  doorway?: Passable;
}

export function createSiege(opts: SiegeOptions): Siege {
  const { world, rules, structures, gates, passable, doorway } = opts;
  const tileOf = (cell: Point) => [cell.x >> 1, cell.y >> 1] as const;

  const canStrike = (u: BattleEntity, cell: Point, forced = false) => {
    if (!isSiegeEquipment(u) || (u.unit!.side === gates.owner && !forced)) {
      return false;
    }
    const state = structures.state(...tileOf(cell));
    if (state === undefined || state === 2) return false;
    if (u.unit!.type !== 5) return true;
    // A juggernaut rams only the doors of a shut gate, never a wall or tower.
    const gate = structures.gateAt(...tileOf(cell));
    return gate !== undefined && isShut(gates.list[gate]);
  };
  const canReach = (u: BattleEntity, cell: Point) =>
    canReachStructure(u, cell, rules, STRIKE_RULES, passable, doorway);

  /** The first cell a unit heading straight for `cell` finds a structure on. */
  const inTheWay = (u: BattleEntity, cell: Point): Point | undefined => {
    let at = cellOf(rules, u.position!);
    while (at.x !== cell.x || at.y !== cell.y) {
      at = {
        x: at.x + Math.sign(cell.x - at.x),
        y: at.y + Math.sign(cell.y - at.y),
      };
      if (
        structures.state(...tileOf(at)) !== undefined &&
        !passable(at.x, at.y)
      )
        return at;
    }
    return undefined;
  };

  /**
   * The cell a unit ordered at `cell` aims at, and for a juggernaut at a
   * gate the cell it rams from, or undefined if it cannot attack there.
   */
  const aimFor = (
    u: BattleEntity,
    cell: Point,
    forced: boolean
  ): { cell: Point; from?: Point } | undefined => {
    if (!canStrike(u, cell, forced)) return undefined;
    if (u.unit!.type !== 5) return canReach(u, cell) ? { cell } : undefined;
    // The wall over a gate is out of a ram's reach; its doors are the gate too.
    const gate = structures.gateAt(...tileOf(cell));
    if (gate !== undefined) {
      const g = gates.list[gate];
      const aim = g.cells[0];
      if (canReach(u, aim)) return { cell: aim, from: rammingSpot(g) };
    } else if (canReach(u, cell)) {
      return { cell };
    }
    const first = inTheWay(
      u,
      gate === undefined ? cell : gates.list[gate].cells[0]
    );
    return first && canStrike(u, first, forced) && canReach(u, first)
      ? { cell: first }
      : undefined;
  };

  return {
    canStrike,
    aimAt(p, units, forced = false) {
      const cell = cellOf(rules, p);
      return units.some((u) => canStrike(u, cell, forced)) ? cell : undefined;
    },
    order(units, cell, forced = false) {
      let taken = false;
      for (const u of units) {
        const aim = aimFor(u, cell, forced);
        if (!aim) continue;
        taken = true;
        u.strike = { ...aim, ...(forced && { forced }) };
        u.target = undefined;
        u.path = undefined;
        u.hold = false;
        u.patrol = undefined;
        u.flee = undefined;
        u.forcedMove = false;
        u.attackMove = false;
      }
      return taken;
    },
    land(events) {
      const hits: StructureHit[] = [];
      for (const ev of events) {
        if (ev.strike === undefined) continue;
        const x = Math.floor(ev.x / TILE_PX);
        const y = Math.floor(ev.y / TILE_PX);
        const result = structures.hit(x, y, ev.strike);
        if (!result) continue;
        const gate = structures.gateAt(x, y);
        hits.push({
          x: ev.x,
          y: ev.y,
          destroyed: result === 'destroyed',
          gateBroken:
            ev.type === 5 && gate !== undefined && gates.list[gate].state > 0,
        });
      }
      for (const u of world.with('position', 'unit')) {
        if (!u.strike || canStrike(u, u.strike.cell, u.strike.forced)) {
          continue;
        }
        u.strike = undefined;
        u.path = u.path?.slice(0, 1); // the step it is taking
      }
      return hits;
    },
  };
}

/**
 * Where a juggernaut stands to ram a gate (its first cell): right in front of
 * the doors, its ram centred on them. The siege AI (FUN_0040d3d0) sends it
 * to (2, 3) from the corner of the gate's block and has it ram (2, 2), the
 * first cell of the doors (FUN_00408640 takes the corner from the gate site
 * at +0x2740). A gate the EXE has no site for gets no spot.
 */
export function rammingSpot(g: BattleGate): Point | undefined {
  if (!g.shutTiles) return undefined;
  const x = Math.min(...g.cells.map((c) => c.x));
  const y = Math.min(...g.cells.map((c) => c.y));
  return { x, y: y + 1 };
}

/** Seconds between the enemy siege orders. */
const SIEGE_SECONDS = 2;

/**
 * The enemy's siege of our castle: every two seconds, attackers with nothing
 * to fight turn to our nearest shut gate. Siege equipment attacks it; the
 * others march up and wait for it to break, also when no siege equipment is
 * left, as in the EXE (FUN_0040d380). This is a simple version of the EXE's
 * siege AI (FUN_0044af60, FUN_0040e1e0), which also shoots at walls and keeps
 * the others back while its siege equipment works. Returns the system, which
 * keeps its own timer.
 */
export function createSiegeSystem(gates: Gates, siege: Siege) {
  let wait = SIEGE_SECONDS;
  return (world: World<BattleEntity>, dt: number): void => {
    if (gates.owner !== 0 || (wait -= dt) > 0) return;
    wait = SIEGE_SECONDS;
    const shut = gates.list
      .map((_, i) => i)
      .filter((i) => isShut(gates.list[i]));
    if (!shut.length) return;
    for (const u of world.with('position', 'unit')) {
      if (
        u.unit.side !== 1 ||
        !alive(u) ||
        u.target ||
        u.strike ||
        u.path?.length ||
        u.flee
      ) {
        continue;
      }
      const cellsTo = (i: number) => {
        const c = gateCentre(gates.list[i]);
        return Math.hypot(
          u.position.x / CELL_PX - c.x,
          u.position.y / CELL_PX - c.y
        );
      };
      const nearest = [...shut].sort((a, b) => cellsTo(a) - cellsTo(b));
      if (
        isSiegeEquipment(u) &&
        nearest.some((i) => siege.order([u], gates.list[i].cells[0]))
      ) {
        continue;
      }
      if (cellsTo(nearest[0]) < 4) continue;
      u.path = gates.pathTo(u, nearest[0]);
    }
  };
}
