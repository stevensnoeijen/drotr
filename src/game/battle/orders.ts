import { findPath, type Passable, type Point } from '~/engine/grid/pathfinding';
import {
  cellKey,
  fitsBlock,
  placesNear,
  walkOrder,
} from '~/engine/grid/places';
import { walkBack } from '~/engine/grid/walk-back';
import { alive } from '~/engine/units/entity';

import { CELL_GRID, CELL_PX, type CountyMap } from '../formats/map';
import { freeCellNear } from './deploy';
import type { BattleEntity } from './entity';
import { canAttack, footprint, walkSpeed } from './unit-rules';

/** Panel buttons (FUN_0045db60 hotkeys W A S G P F L M C N B; meanings from the help text at 0x46da7c..). */
export type Command =
  | 'walk'
  | 'attack'
  | 'stop'
  | 'guard'
  | 'patrol'
  | 'flee'
  | 'leave'
  | 'manoeuvre'
  | 'coward'
  | 'normal'
  | 'berserk';

/** Walk (default), Attack (fight on the way), Patrol or Manoeuvre (add a route point), chosen with the panel buttons for the next order. */
export type OrderMode = 'walk' | 'attack' | 'patrol' | 'manoeuvre';

/** The hotkey of each command. */
export const COMMAND_KEYS: Record<Command, string> = {
  walk: 'W',
  attack: 'A',
  stop: 'S',
  guard: 'G',
  patrol: 'P',
  flee: 'F',
  leave: 'L',
  manoeuvre: 'M',
  coward: 'C',
  normal: 'N',
  berserk: 'B',
};

/**
 * Applies a panel command to the selected units. Walk, Attack and Patrol
 * only pick the mode of the next order: the new mode is returned (else
 * undefined). Flee makes each unit run (`flee`), but a guard keeps its post
 * (FUN_0045c3b0). Leave is not an order to units: it gives up the battle.
 */
export function applyCommand(
  c: Exclude<Command, 'leave'>,
  selected: readonly BattleEntity[],
  flee: (u: BattleEntity) => void
): OrderMode | undefined {
  switch (c) {
    case 'walk':
    case 'attack':
    case 'patrol':
    case 'manoeuvre':
      return c;
    case 'stop':
      for (const u of selected) {
        u.flee = undefined;
        u.path = undefined;
        u.target = undefined;
        u.strike = undefined;
        u.forcedMove = false;
        u.attackMove = false;
        u.patrol = undefined;
        u.route = undefined;
        u.pace = undefined;
        u.hold = false;
      }
      return undefined;
    case 'guard':
      for (const u of selected) {
        u.path = undefined;
        u.target = undefined;
        u.strike = undefined;
        u.forcedMove = false;
        u.patrol = undefined;
        u.route = undefined;
        u.pace = undefined;
        u.hold = true;
      }
      return undefined;
    case 'flee':
      for (const u of selected) if (!u.hold) flee(u);
      return undefined;
    case 'coward':
    case 'normal':
    case 'berserk':
      for (const u of selected) u.mind = c;
      return undefined;
  }
}

export interface OrderGround {
  map: CountyMap;
  passable: Passable;
  doorway?: Passable;
  /** Every unit on the field: places are kept clear of those outside the order that stand still. */
  units?: Iterable<BattleEntity>;
  /** Cells no unit gets a place on: the castle gateways. */
  keepClear?: readonly Point[];
}

/** The keys (`cellKey`) of the cells to keep clear. */
const clearKeys = (ground: OrderGround) =>
  (ground.keepClear ?? []).map((c) => cellKey(CELL_GRID, c.x, c.y));

/** Cells a group's search for places looks at, per unit size. */
const PLACE_NODES = 4096;
/** Cells around the leader's space and its way in that a search for a big follower's way in may use. */
const BOX_MARGIN = 4;

/**
 * A right-click order for the selected units: attack `enemy` if the click
 * was on one ("click on an enemy to attack"), else walk to `p` (world
 * pixels) in the given mode. With `formation` walking off (the EXE's
 * default), each unit walks on a path of its own (FUN_00459b80) to a place
 * of its own near the clicked cell (`spreadOut`), where the EXE sends every
 * one to the clicked cell itself. With it on (FUN_0044b430), and always for
 * a patrol (FUN_0044b180), the group follows one leader (`followLeader`); if
 * the leader finds no path, nobody moves. A unit without a path stays where
 * it is, and units that cannot attack `enemy` carry on with what they were
 * doing. The units sent walking keep to the pace of the slowest of them
 * (`keepPace`).
 */
export function orderUnits(
  selected: readonly BattleEntity[],
  p: Point,
  enemy: BattleEntity | undefined,
  mode: OrderMode | null,
  ground: OrderGround,
  formation = false
): void {
  const goal = { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) };
  const walkers = selected.filter((u) => !enemy || canAttack(u, enemy));
  const paths: ReadonlyMap<BattleEntity, Point[] | null> = enemy
    ? new Map(walkers.map((u) => [u, null]))
    : formation || mode === 'patrol'
      ? followLeader(walkers, goal, ground)
      : spreadOut(walkers, goal, ground);
  for (const [u, path] of paths) {
    u.strike = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.route = undefined;
    u.flee = undefined;
    u.stuck = false;
    u.waiting = 0;
    u.pace = undefined;
    if (enemy) {
      u.target = enemy;
      u.ordered = true;
      u.forcedMove = false;
      u.path = undefined;
      continue;
    }
    const from = cellOf(u);
    u.target = undefined;
    u.attackMove = mode === 'attack';
    u.path = path?.length ? path : undefined;
    u.forcedMove = !!u.path;
    if (u.path && mode === 'patrol') u.patrol = [from, u.path.at(-1) ?? from];
  }
  keepPace([...paths.keys()].filter((u) => u.path));
}

/**
 * The units of one order walk at the pace of the slowest of them, so fast
 * ones (knights) do not run ahead of slow ones (catapults). The EXE has each
 * walk at its own speed.
 */
function keepPace(units: readonly BattleEntity[]): void {
  if (units.length < 2) return;
  const pace = Math.min(...units.map(walkSpeed));
  for (const u of units) u.pace = pace;
}

const cellOf = (u: BattleEntity): Point => ({
  x: Math.floor(u.position!.x / CELL_PX),
  y: Math.floor(u.position!.y / CELL_PX),
});

/** Whether a unit of `u`'s size can stand with its first cell on (x, y). */
const fitsFor = (u: BattleEntity, passable: Passable): Passable =>
  fitsBlock(passable, CELL_GRID, footprint(u.unit!.type));

/** Manhattan distance between two cells. */
const manhattan = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * The path of a unit to `goal` round the terrain only, whoever stands in the
 * way (FUN_004593f0). A goal the unit cannot stand on, with any of its four
 * cells for a 2x2 unit, comes back towards it cell by cell until it can.
 * Empty when that ends where the unit stands, null when there is no path.
 */
export function orderPath(
  u: BattleEntity,
  goal: Point,
  { passable, doorway }: Omit<OrderGround, 'map'>
): Point[] | null {
  const last = CELL_GRID - footprint(u.unit!.type);
  const fits = fitsFor(u, passable);
  const from = cellOf(u);
  const to = walkBack(
    from,
    { x: Math.min(last, goal.x), y: Math.min(last, goal.y) },
    (c) => fits(c.x, c.y)
  );
  return to ? findPath(fits, CELL_GRID, from, to, undefined, doorway) : [];
}

/** Cells (keys from `cellKey`) of the units outside `order` that stand still. */
function standing(
  order: readonly BattleEntity[],
  units: Iterable<BattleEntity> = []
): Set<number> {
  const mine = new Set(order);
  const taken = new Set<number>();
  for (const u of units) {
    if (mine.has(u) || !alive(u) || u.path?.length || !u.position) continue;
    const c = cellOf(u);
    const n = footprint(u.unit!.type);
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        taken.add(cellKey(CELL_GRID, c.x + dx, c.y + dy));
      }
    }
  }
  return taken;
}

/**
 * Formation walking off: every unit gets a place of its own among the
 * cells fewest steps from the clicked cell (`placesNear`), clear of the
 * others and of units outside the order that stand still, and walks there on
 * a path of its own. So a group sent into a courtyard ends up inside it, not
 * partly behind its walls. The units nearest the click, which get there
 * first, take the places furthest from where the nearest one comes in, so
 * the ones after them need not pass through them. A click on ground nobody
 * can stand on counts from the first open cell on the way back from it to
 * the unit nearest it.
 */
function spreadOut(
  units: readonly BattleEntity[],
  goal: Point,
  ground: OrderGround
): Map<BattleEntity, Point[] | null> {
  const sorted = [...units].sort(
    (a, b) => manhattan(cellOf(a), goal) - manhattan(cellOf(b), goal)
  );
  const first = sorted[0];
  if (!first) return new Map();
  const open = fitsBlock(ground.passable, CELL_GRID, 1);
  const start = open(goal.x, goal.y)
    ? goal
    : (walkBack(cellOf(first), goal, (c) => open(c.x, c.y)) ?? cellOf(first));
  const lead = orderPath(first, start, ground);
  const places = placesNear(
    ground.passable,
    CELL_GRID,
    start,
    sorted.map((u) => footprint(u.unit!.type)),
    {
      taken: standing(units, ground.units),
      keepClear: new Set(clearKeys(ground)),
      maxNodes: PLACE_NODES,
      doorway: ground.doorway,
      approach: lead ? [cellOf(first), ...lead] : undefined,
    }
  );
  return new Map(
    sorted.map((u, i) => [u, orderPath(u, places[i] ?? goal, ground)])
  );
}

/** Steps more than a straight walk that a follower's place may be from the leader's, and still be in its space. */
const SPACE_SLACK = 2;

/**
 * Formation walking (FUN_0044b430, English build): the leader is the unit
 * nearest to `goal` by Manhattan distance, the first one on a tie. It paths
 * to the goal; each of the others gets a copy of its steps, so its path is
 * the leader's shifted by the distance between them and the group arrives in
 * the shape it set out in. The copy is not checked against the ground: a
 * follower finds its own way to its place when it reaches a cell it cannot
 * enter (FUN_004580e0, `movementSystem`). With no path for the leader nobody
 * gets the order; with the leader there already it stops and the others carry
 * on with what they were doing.
 *
 * Unlike the EXE, a follower whose place is not in the leader's space (see
 * `strayPlaces`), such as one behind a wall or off the map, walks on a path of
 * its own to the free place in that space nearest its own.
 */
function followLeader(
  units: readonly BattleEntity[],
  goal: Point,
  ground: OrderGround
): Map<BattleEntity, Point[] | null> {
  let leader: BattleEntity | undefined;
  let best = Infinity;
  for (const u of units) {
    const d = manhattan(cellOf(u), goal);
    if (d < best) {
      best = d;
      leader = u;
    }
  }
  const path = leader && orderPath(leader, goal, ground);
  if (!leader || !path) return new Map();
  if (!path.length) return new Map([[leader, path]]);
  const start = cellOf(leader);
  const paths = new Map<BattleEntity, Point[] | null>(
    units.map((u) => {
      const c = cellOf(u);
      const [dx, dy] = [c.x - start.x, c.y - start.y];
      return [u, path.map((s) => ({ x: s.x + dx, y: s.y + dy }))];
    })
  );
  const placed = strayPlaces(units, leader, path, ground);
  for (const [u, place] of placed) paths.set(u, orderPath(u, place, ground));
  return paths;
}

/**
 * The places of the followers whose copied place is not in the leader's
 * space: a place is in it when it is no more than `SPACE_SLACK` steps more
 * than a straight walk from where the leader ends (`walkOrder`) and the
 * follower fits there. Each such follower gets the free place in the space
 * nearest its own, clear of the leader's, the other followers' and units
 * outside the order that stand still; one that finds none keeps its copy.
 *
 * Big followers (knights, siege engines) are placed after the one-cell
 * ones, as with formation walking off: one whose copied place is taken, or
 * that it could not walk to past the places given out before it (a hole in
 * the crowd), gets the free place it can walk to fewest steps from where the
 * leader ends, nearest its own among those as far. So does one whose place
 * would shut a big unit placed before it out of its own, such as one in a
 * gatehouse passage. The ones whose places are furthest in go first.
 */
function strayPlaces(
  units: readonly BattleEntity[],
  leader: BattleEntity,
  path: readonly Point[],
  ground: OrderGround
): Map<BattleEntity, Point> {
  const start = cellOf(leader);
  const end = path[path.length - 1];
  const placeOf = (u: BattleEntity) => {
    const c = cellOf(u);
    return { x: end.x + c.x - start.x, y: end.y + c.y - start.y };
  };
  const chebyshev = (c: Point) =>
    Math.max(Math.abs(c.x - end.x), Math.abs(c.y - end.y));
  const reach = Math.max(...units.map((u) => chebyshev(placeOf(u))));
  // How far the space reaches, in steps from where the leader ends.
  const far = reach + SPACE_SLACK + 4;
  // No place on these, though units walk through them.
  const clear = new Set(clearKeys(ground));
  // The space stops at them, so a place beyond a gateway is on the other
  // side of the walls from the leader's, however straight the walk there.
  const fit = fitsBlock(ground.passable, CELL_GRID, 1);
  const endKey = cellKey(CELL_GRID, end.x, end.y);
  const { cells, steps } = walkOrder(
    (x, y) => {
      const k = cellKey(CELL_GRID, x, y);
      return fit(x, y) && (k === endKey || !clear.has(k));
    },
    CELL_GRID,
    end,
    PLACE_NODES,
    far,
    ground.doorway
  );
  const stepsTo = new Map(
    cells.map((c, i) => [cellKey(CELL_GRID, c.x, c.y), steps[i]])
  );
  const used = standing(units, ground.units);
  const blockOf = (n: number, c: Point) => {
    const keys: number[] = [];
    for (let dy = 0; dy < n; dy++) {
      for (let dx = 0; dx < n; dx++) {
        keys.push(cellKey(CELL_GRID, c.x + dx, c.y + dy));
      }
    }
    return keys;
  };
  const block = (u: BattleEntity, c: Point) =>
    blockOf(footprint(u.unit!.type), c);
  const fits = (u: BattleEntity, c: Point) => {
    const s = stepsTo.get(cellKey(CELL_GRID, c.x, c.y));
    return (
      s !== undefined &&
      s <= chebyshev(c) + SPACE_SLACK &&
      fitsFor(u, ground.passable)(c.x, c.y) &&
      !block(u, c).some((k) => clear.has(k))
    );
  };
  const out = new Map<BattleEntity, Point>();
  const astray: BattleEntity[] = [];
  const big = (u: BattleEntity) => u !== leader && footprint(u.unit!.type) > 1;
  for (const u of units) {
    const c = placeOf(u);
    if (big(u)) continue;
    if (u === leader || fits(u, c)) {
      for (const k of block(u, c)) used.add(k);
    } else {
      astray.push(u);
    }
  }
  const free = (u: BattleEntity, c: Point) =>
    !block(u, c).some((k) => used.has(k));
  for (const u of astray) {
    const want = placeOf(u);
    let bestPlace: Point | undefined;
    let bestD = Infinity;
    for (const c of cells) {
      const d = (c.x - want.x) ** 2 + (c.y - want.y) ** 2;
      if (d >= bestD || !fits(u, c) || block(u, c).some((k) => used.has(k))) {
        continue;
      }
      bestD = d;
      bestPlace = c;
    }
    if (!bestPlace) continue;
    out.set(u, bestPlace);
    for (const k of block(u, bestPlace)) used.add(k);
  }
  const depth = (u: BattleEntity) =>
    stepsTo.get(cellKey(CELL_GRID, placeOf(u).x, placeOf(u).y)) ?? Infinity;
  // Furthest in first, so one further out can be kept from shutting them
  // out.
  const bigs = units.filter(big).sort((a, b) => depth(a) - depth(b));
  const back = Math.max(0, path.length - 1 - far);
  const comingIn = [
    ...path.slice(0, back + 1).reverse(),
    ...path.slice(back + 1),
  ];
  // The searches for ways in keep to the space and the last of the
  // leader's path into it, with a margin: a way round further out is no way
  // in, and a search that finds none stops there instead of combing the map.
  const area = [...cells, ...path.slice(back)];
  const box = {
    x0: Math.min(...area.map((c) => c.x)) - BOX_MARGIN,
    y0: Math.min(...area.map((c) => c.y)) - BOX_MARGIN,
    x1: Math.max(...area.map((c) => c.x)) + BOX_MARGIN,
    y1: Math.max(...area.map((c) => c.y)) + BOX_MARGIN,
  };
  const openFor = (n: number, taken: (k: number) => boolean) => {
    const fit = fitsBlock(ground.passable, CELL_GRID, n);
    return (x: number, y: number) => {
      if (
        x < box.x0 ||
        y < box.y0 ||
        x + n - 1 > box.x1 ||
        y + n - 1 > box.y1
      ) {
        return false;
      }
      if (!fit(x, y)) return false;
      for (let dy = 0; dy < n; dy++) {
        for (let dx = 0; dx < n; dx++) {
          if (taken(cellKey(CELL_GRID, x + dx, y + dy))) return false;
        }
      }
      return true;
    };
  };
  // Where a unit `n` cells wide comes in, past the cells `taken` says are
  // taken: the first cell of the leader's path it fits on, going back from
  // a little before the space.
  const entry = (n: number, taken: (k: number) => boolean) => {
    const open = openFor(n, taken);
    return comingIn.find((c) => open(c.x, c.y));
  };
  // The cells a unit `n` cells wide covers on its way in to `to`, or none
  // when it can't get there.
  const wayIn = (n: number, to: Point, taken: (k: number) => boolean) => {
    const from = entry(n, taken);
    if (!from) return undefined;
    const route = findPath(
      openFor(n, taken),
      CELL_GRID,
      from,
      to,
      PLACE_NODES,
      ground.doorway
    );
    const last = route?.at(-1) ?? from;
    if (!route || last.x !== to.x || last.y !== to.y) return undefined;
    return new Set([from, ...route].flatMap((c) => blockOf(n, c)));
  };
  // The big places given out that their units can walk to.
  const kept: { n: number; at: Point; keys: number[] }[] = [];
  if (footprint(leader.unit!.type) > 1) {
    const n = footprint(leader.unit!.type);
    kept.push({ n, at: end, keys: blockOf(n, end) });
  }
  for (const u of bigs) {
    const want = placeOf(u);
    const n = footprint(u.unit!.type);
    const room = (c: Point) => fits(u, c) && free(u, c);
    const taken = (k: number) => used.has(k);
    const from = entry(n, taken);
    const walkable = new Set(
      from
        ? walkOrder(
            openFor(n, taken),
            CELL_GRID,
            from,
            PLACE_NODES,
            Infinity,
            ground.doorway
          ).cells.map((c) => cellKey(CELL_GRID, c.x, c.y))
        : []
    );
    // The others' ways in, past every place but their own.
    const ways = kept.flatMap((p) => {
      const own = new Set(p.keys);
      const past = (k: number) => used.has(k) && !own.has(k);
      const way = wayIn(p.n, p.at, past);
      return way ? [{ ...p, past, way }] : [];
    });
    // It can walk there, and standing there it doesn't shut any of the
    // others out of theirs.
    const ok = (c: Point) => {
      if (!room(c) || !walkable.has(cellKey(CELL_GRID, c.x, c.y))) {
        return false;
      }
      const mine = new Set(blockOf(n, c));
      return ways.every(
        (p) =>
          ![...mine].some((k) => p.way.has(k)) ||
          wayIn(p.n, p.at, (k) => mine.has(k) || p.past(k)) !== undefined
      );
    };
    // Fewest steps from where the leader ends, so it stays in the space
    // rather than outside it; of those, nearest its own place.
    const score = (c: Point) =>
      (stepsTo.get(cellKey(CELL_GRID, c.x, c.y)) ?? Infinity) * 1e6 +
      (c.x - want.x) ** 2 +
      (c.y - want.y) ** 2;
    let place: Point | undefined;
    if (ok(want)) {
      place = want;
    } else {
      // Else the nearest it can get to; with none, the nearest free one.
      const byScore = cells.filter(room).sort((a, b) => score(a) - score(b));
      place = byScore.find(ok);
      if (place) out.set(u, place);
      else if (byScore.length) out.set(u, byScore[0]);
    }
    const at = place ?? out.get(u);
    if (!at) continue;
    const keys = blockOf(n, at);
    for (const k of keys) used.add(k);
    if (place) kept.push({ n, at: place, keys });
  }
  return out;
}

/** Sends a unit running to the free cell nearest to `goal`, whatever it was doing. */
export function runTo(u: BattleEntity, goal: Point, ground: OrderGround): void {
  const g = freeCellNear(ground.map, null, goal.x, goal.y, new Set()) ?? goal;
  const from = {
    x: Math.floor(u.position!.x / CELL_PX),
    y: Math.floor(u.position!.y / CELL_PX),
  };
  u.target = undefined;
  u.flee = undefined;
  u.patrol = undefined;
  u.stuck = false;
  u.waiting = 0;
  u.route = undefined;
  u.pace = undefined;
  u.attackMove = false;
  u.path =
    findPath(ground.passable, CELL_GRID, from, g, undefined, ground.doorway) ??
    undefined;
  u.forcedMove = !!u.path;
}

/** A route takes 1 to 18 points (FUN_0045c2a0: the 19th click starts it with 18). */
export const MAX_ROUTE_POINTS = 18;

/**
 * Sets the units off on a manoeuvre route (FUN_0045c330): each walks an
 * ordinary path to the first point (cells), then to the others in turn
 * (`route`, walked by the movement system). Units without a path to the
 * first point stay where they are; the others keep to the pace of the
 * slowest of them all the way (`keepPace`).
 */
export function startRoute(
  units: readonly BattleEntity[],
  points: readonly Point[],
  ground: OrderGround
): void {
  const [first, ...rest] = points;
  if (!first) return;
  const off: BattleEntity[] = [];
  for (const u of units) {
    const path = findPath(
      fitsFor(u, ground.passable),
      CELL_GRID,
      cellOf(u),
      first,
      undefined,
      ground.doorway
    );
    if (!path) continue;
    off.push(u);
    u.pace = undefined;
    u.target = undefined;
    u.strike = undefined;
    u.hold = false;
    u.patrol = undefined;
    u.flee = undefined;
    u.attackMove = false;
    u.stuck = false;
    u.waiting = 0;
    u.path = path;
    u.forcedMove = true;
    u.route = rest.map((c) => ({ ...c }));
  }
  keepPace(off);
}

/**
 * A Shift + right-click: queues the order after what each selected unit is
 * already doing, attack `enemy` if the click was on one, else walk to `p`
 * (world pixels). A unit with nothing to do (or only patrolling or
 * guarding) takes the order at once, as with a plain right-click. Not in the
 * original, which only chains moves with Manoeuvre.
 */
export function queueOrder(
  selected: readonly BattleEntity[],
  p: Point,
  enemy: BattleEntity | undefined,
  ground: OrderGround
): void {
  const goal = { x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) };
  for (const u of selected) {
    if (enemy && !canAttack(u, enemy)) continue;
    const busy =
      !u.patrol && !u.hold && (!!u.path?.length || !!u.target || !!u.strike);
    if (!busy) {
      orderUnits([u], p, enemy, null, ground);
      continue;
    }
    if ((u.route?.length ?? 0) >= MAX_ROUTE_POINTS) continue;
    (u.route ??= []).push(enemy ? { ...goal, target: enemy } : goal);
  }
}
