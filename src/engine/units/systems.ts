import type { World } from 'miniplex';

import {
  canSearch,
  findPath,
  nearestPassable,
  nearestReachable,
  STEPS,
  type Passable,
  type Point,
  type SearchBudget,
} from '../grid/pathfinding';
import { walkOrder } from '../grid/places';
import { walkBack } from '../grid/walk-back';
import {
  alive,
  Anim,
  directionFor,
  type ProjectileKind,
  type UnitEntity,
} from './entity';
import {
  breakPoint,
  cellCentre,
  cellDistance,
  cellOf,
  fightsInMelee,
  footprintCells,
  isElevated,
  leash,
  reach,
  shotBlocked,
  stanceOf,
  wallBetween,
  type UnitRules,
} from './rules';

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Seconds before a unit tries again a target it found no path to. */
const AVOID_SECONDS = 4;
/** Steps of a walker's path that a friend making way for it keeps off. */
const MAKE_WAY_AHEAD = 6;
/** Steps of the friend it made way for that a unit stepping back keeps off. */
const RETURN_AHEAD = 2;
/** Steps from its goal within which a walker that units standing still shut out settles for a cell nearer it. */
const SETTLE_STEPS = 8;
/**
 * How many of the `shut` waits for room a walker waits out before it gives
 * up waiting: walkers that waited as long then count as standing still, and
 * it settles for the free cell nearest its goal it can get to.
 */
const ROOM_WAITS = 2;
/**
 * Seconds a walker shut out of a free goal waits at a time while friends
 * near it walk on: then it looks for a way past the friends standing in it,
 * which step aside, instead of giving up.
 */
const STUCK_SECONDS = 3;
/** Cells (either way) within which a walking friend counts as its group moving on. */
const GROUP_CELLS = 16;

/**
 * Picks targets. Each idle unit looks for an enemy once every
 * `rules.scanFrames` frames, the units taking turns, and attacks the nearest
 * one (in cells, see `cellDistance`) if it is within its detection range.
 * Units walking under orders, running or already fighting (an enemy or a
 * structure) do not look. A unit the rules mark `adjacentOnly` looks every
 * frame instead, at enemies in the cells next to it only. A target a unit picked itself is dropped once it
 * runs past the
 * stance's leash; one the player gave is kept.
 */
export function targetingSystem(
  world: World<UnitEntity>,
  rules: UnitRules,
  dt = 0
): void {
  const units = [...world.with('unit', 'position', 'stats', 'health')].filter(
    alive
  );
  const period = rules.scanFrames * rules.frameSeconds;
  units.forEach((e, i) => {
    // This unit's turn to look comes once a period; the first one is
    // staggered by its place in the list.
    e.scanIn = (e.scanIn ?? (i % rules.scanFrames) * rules.frameSeconds) - dt;
    // A frame's worth of seconds added up in floating point can fall a hair
    // short of the turn; a turn that is that close counts as come.
    const slack = rules.frameSeconds * 1e-6;
    const adjacentOnly = rules.adjacentOnly?.(e) ?? false;
    const due = adjacentOnly || e.scanIn <= slack;
    while (e.scanIn <= slack) e.scanIn += period;

    if (e.target && !alive(e.target)) e.target = undefined;
    if (
      e.target &&
      !e.ordered &&
      !e.hold &&
      cellDistance(rules, e.position, e.target.position!) > leash(e, rules)
    ) {
      e.target = undefined;
      e.path = undefined;
    }
    if (
      !due ||
      e.target ||
      e.strike ||
      (e.forcedMove && !e.attackMove && (!e.stuck || e.selected)) ||
      e.flee
    ) {
      return;
    }
    const range = adjacentOnly ? 1 : rules.detectCells(e);
    let best: UnitEntity | undefined;
    let bd = Infinity;
    for (const o of units) {
      if (
        o.unit.side === e.unit.side ||
        !rules.canAttack(e, o) ||
        e.avoid?.some((a) => a.target === o)
      ) {
        continue;
      }
      const d = cellDistance(rules, e.position, o.position);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    if (best && range > 0 && bd <= range) {
      e.target = best;
      e.ordered = false;
      e.path = undefined;
    }
  });
}

/**
 * Walks units along their paths and chases targets until they are within
 * reach. A reloaded shooter whose shot the terrain stops (`shotBlocked`)
 * walks towards its target although it is within reach, even one holding
 * its post. Units never share a cell: a unit reserves the cells of its next step
 * before entering them, waits while another unit holds them, and after a
 * short wait re-routes around the occupied cells. A friend in the way that
 * is walking on is waited for as long as it takes: it leaves the cell by
 * itself. Two walking friends that want each other's cells trade them
 * (`swaps`). An idle friend in the way steps aside (`makeWay`) and is
 * waited for like one walking on.
 *
 * A unit with a `pace` walks no faster than that until its walk is over (at
 * the end of its route; a patrol goes on), or it turns on an enemy or runs.
 *
 * Every search this step takes from `budget`, shared by all units. Once it
 * is spent, units that need a new path wait where they are and try again on
 * a later step, when the budget has been refilled.
 */
export function movementSystem(
  world: World<UnitEntity>,
  dt: number,
  rules: UnitRules,
  passable: Passable,
  doorway?: Passable,
  budget?: SearchBudget
): void {
  const size = rules.gridSize;
  const units = [...world.with('position', 'unit', 'stats')].filter(alive);
  const occupied = new Map<number, UnitEntity>();
  const key = (c: Point) => c.x * size + c.y;
  const cellsOf = (e: UnitEntity, c: Point) => footprintCells(rules, e, c);
  for (const e of units) {
    for (const c of cellsOf(e, cellOf(rules, e.position))) {
      occupied.set(key(c), e);
    }
  }
  const cellFree = (e: UnitEntity, x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < size &&
    y < size &&
    passable(x, y) &&
    (!occupied.has(x * size + y) || occupied.get(x * size + y) === e);
  // Called for every cell a search looks at, so it walks the footprint
  // without building a list of cells.
  const freeFor = (e: UnitEntity) => {
    const n = e.unit ? rules.footprint(e.unit.type) : 1;
    return (x: number, y: number) => {
      for (let dy = 0; dy < n; dy++) {
        for (let dx = 0; dx < n; dx++) {
          if (!cellFree(e, x + dx, y + dy)) return false;
        }
      }
      return true;
    };
  };
  const inGrid = (c: Point) => c.x >= 0 && c.y >= 0 && c.x < size && c.y < size;
  /** Whether `e` standing at `c` keeps off every cell to keep clear (`rules.keepClear`). */
  const clearAt = (e: UnitEntity, c: Point) =>
    !rules.keepClear || !cellsOf(e, c).some((k) => rules.keepClear!(k.x, k.y));
  /**
   * The way on for a held-up walker: a path, the frames to wait before it
   * looks again when other units leave it no way for now (only under the
   * game's `waitForRoom` rule), or undefined when there is none. A goal that
   * a unit stands on (one walking past does not count) or that is not open
   * ground gives way to the free cell fewest steps from it, walking from it,
   * that the unit can get to: so it stays in the space it was sent to. One
   * that units standing still shut it out from gives way the same.
   */
  const wayOn = (e: UnitEntity, goal: Point): Point[] | number | undefined => {
    const keep = !!rules.waitForRoom;
    const waited = e.waitedForRoom ?? 0;
    const wait = (frames: number) => {
      e.waitedForRoom = waited + frames;
      return frames;
    };
    const shut = () => wait(rules.retryFrames.shut);
    // Waited long enough: walkers that have waited as long themselves count
    // as standing still too (a jam, not a queue that moves), and it no longer
    // waits for room.
    const enough = ROOM_WAITS * rules.retryFrames.shut;
    const n = rules.footprint(e.unit!.type);
    const at = cellOf(rules, e.position!);
    const other = (c: Point) => {
      const holder = inGrid(c) ? occupied.get(key(c)) : undefined;
      return !!holder && holder !== e;
    };
    const taken = (c: Point) => cellsOf(e, c).some(other);
    // A unit walking past does not take the goal: it is gone before long.
    const settled = (c: Point) =>
      cellsOf(e, c).some((k) => {
        const holder = inGrid(k) ? occupied.get(key(k)) : undefined;
        return (
          !!holder &&
          holder !== e &&
          (!holder.path?.length ||
            (done && (holder.waitedForRoom ?? 0) >= enough))
        );
      });
    const ground = (c: Point) =>
      cellsOf(e, c).every((k) => inGrid(k) && passable(k.x, k.y));
    // Its goal is free and its group still walks on (friends near it that
    // have not waited as long): it does not give up or settle, but waits
    // and looks again. With nobody near it moving, it gives up as before.
    const stuckFrames = Math.round(STUCK_SECONDS / rules.frameSeconds);
    const patient =
      keep &&
      ground(goal) &&
      clearAt(e, goal) &&
      !cellsOf(e, goal).some((k) => {
        const holder = inGrid(k) ? occupied.get(key(k)) : undefined;
        return !!holder && holder !== e && !holder.path?.length;
      }) &&
      units.some(
        (f) =>
          f !== e &&
          f.unit.side === e.unit!.side &&
          !!f.path?.length &&
          (f.waitedForRoom ?? 0) < stuckFrames &&
          Math.max(
            Math.abs(f.position.x - e.position!.x),
            Math.abs(f.position.y - e.position!.y)
          ) <=
            GROUP_CELLS * rules.cellPx
      );
    const done = waited >= enough && !patient;
    if (keep) {
      // Cells around it without another unit, and whether one of them is open ground.
      let room = 0;
      let open = false;
      for (let dy = -1; dy <= n; dy++) {
        for (let dx = -1; dx <= n; dx++) {
          const c = { x: at.x + dx, y: at.y + dy };
          const own = dx >= 0 && dy >= 0 && dx < n && dy < n;
          if (own || other(c)) continue;
          room++;
          open ||= inGrid(c) && passable(c.x, c.y);
        }
      }
      if (!open) return wait(rules.retryFrames.boxedIn);
      if (
        !done &&
        (settled(goal) || !ground(goal)) &&
        rules.waitForRoom!(e, goal, room)
      ) {
        return wait(rules.retryFrames.boxedIn);
      }
    }
    // Cells it can get to past units that stand still, walking ones not
    // counted: they move on. Worked out once, when first needed.
    const still = (x: number, y: number) =>
      ground({ x, y }) && !settled({ x, y });
    let reach: Set<number> | undefined;
    const reachable = () => {
      if (!reach) {
        const r = walkOrder(
          still,
          size,
          at,
          rules.chaseNodes,
          Infinity,
          doorway
        );
        if (budget) budget.left -= r.cells.length;
        reach = new Set(r.cells.map(key));
      }
      return reach;
    };
    /** The free cell fewest steps from `from` that it can get to. */
    const nearestFree = (from: Point) =>
      nearestReachable(
        (x, y) => ground({ x, y }),
        size,
        from,
        (x, y) =>
          !taken({ x, y }) &&
          clearAt(e, { x, y }) &&
          reachable().has(key({ x, y })),
        rules.chaseNodes,
        doorway,
        budget
      ) ?? undefined;
    let to = goal;
    if (settled(to) || !ground(to)) {
      const clamp = (v: number) => Math.max(0, Math.min(size - n, v));
      const from = ground(goal)
        ? goal
        : walkBack(at, { x: clamp(goal.x), y: clamp(goal.y) }, ground);
      const free = from && nearestFree(from);
      if (!free) {
        if (!keep || !from) return undefined;
        // It ends its walk where it stands, unless that is a cell to keep clear.
        return done && clearAt(e, at) ? [] : shut();
      }
      to = free;
    }
    // The goal counts as free in the search, though a walker may be on it.
    const search = (free: Passable) =>
      findPath(
        (x, y) => (x === to.x && y === to.y) || free(x, y),
        size,
        at,
        to,
        rules.chaseNodes * 2,
        doorway,
        budget
      );
    const path = search(freeFor(e));
    if (path || !keep) return path ?? undefined;
    // Only worth waiting for if it is units that shut the way, not the ground.
    const around = search((x, y) => ground({ x, y }));
    if (!around) return undefined;
    // Walking units in the way, or a goal still far off (unless it waited
    // long enough): wait for room.
    if (reachable().has(key(to))) return shut();
    if (patient && to === goal) {
      // Stuck that long, it takes the way past the friends standing in it
      // (they step aside as it comes), unless that is the way it has.
      const next = e.path?.[0];
      const same = !!next && next.x === around[0]?.x && next.y === around[0]?.y;
      return waited >= stuckFrames && !same ? around : wait(stuckFrames);
    }
    if (!done && around.length > SETTLE_STEPS) return shut();
    // Near its goal or after waiting long enough, units that stand still (or
    // have waited as long) shut it out, as a group packed round the goal or
    // jammed in a gate does: it settles for the free cell nearest the goal it
    // can get to, and ends its walk where it is if that is where it stands.
    // Never on a cell to keep clear: with no other it waits on.
    const near = nearestFree(to);
    if (!near) return clearAt(e, at) ? [] : shut();
    if (near.x === at.x && near.y === at.y) return [];
    return (
      findPath(still, size, at, near, rules.chaseNodes, doorway, budget) ??
      shut()
    );
  };

  /**
   * A free cell one step from `b` for it to stand aside on, off the cells of
   * the walker `w` and its next few steps: sideways first, else back past
   * it. Undefined when there is none: it never pushes others on.
   */
  const asideFor = (b: UnitEntity, w: UnitEntity): Point | undefined => {
    const path = w.path!;
    const from = cellOf(rules, w.position!);
    const keep = new Set<number>();
    for (const c of cellsOf(w, from)) keep.add(key(c));
    for (const p of path.slice(0, MAKE_WAY_AHEAD)) {
      for (const c of cellsOf(w, p)) keep.add(key(c));
    }
    const at = cellOf(rules, b.position!);
    const fx = Math.sign(path[0].x - from.x);
    const fy = Math.sign(path[0].y - from.y);
    const along = ([dx, dy]: readonly [number, number]) => dx * fx + dy * fy;
    const ground = (c: Point) =>
      cellsOf(b, c).every((k) => inGrid(k) && passable(k.x, k.y));
    const steps = [...STEPS].sort(
      (s, t) => Math.abs(along(s)) - Math.abs(along(t)) || along(s) - along(t)
    );
    for (const [dx, dy] of steps) {
      const c = { x: at.x + dx, y: at.y + dy };
      const fits = cellsOf(b, c).every(
        (k) => cellFree(b, k.x, k.y) && !keep.has(key(k))
      );
      // Not diagonally past a wall corner.
      const corner =
        !dx ||
        !dy ||
        (ground({ x: c.x, y: at.y }) && ground({ x: at.x, y: c.y }));
      if (fits && corner) return c;
    }
    return undefined;
  };

  /**
   * Has `b`, an idle friend standing in the way of the walker `w`, step one
   * cell aside (see `asideFor`) and step back once the walker is past. False
   * when it is not idle (walking, fighting, running or holding its post),
   * stands on the walker's goal (the walker picks another then), or has no
   * room to step aside.
   */
  const makeWay = (b: UnitEntity, w: UnitEntity): boolean => {
    if (
      b.unit?.side !== w.unit!.side ||
      b.path?.length ||
      b.target ||
      b.strike ||
      b.hold ||
      b.flee ||
      b.route?.length ||
      b.patrol
    ) {
      return false;
    }
    const path = w.path!;
    const at = cellOf(rules, b.position!);
    const goal = new Set(cellsOf(w, path[path.length - 1]).map(key));
    if (cellsOf(b, at).some((c) => goal.has(key(c)))) return false;
    const c = asideFor(b, w);
    if (!c) return false;
    // Back to its place once the walker is past: it waits there till then.
    b.path = [c, at];
    b.stepBack = at;
    b.makingWayFor = w;
    b.held = false;
    b.stuck = false;
    b.waiting = 0;
    return true;
  };

  // Their place in the list: of two friends as near their goals, the first goes first.
  const rank = new Map<UnitEntity, number>(units.map((e, i) => [e, i]));
  /** Whether the walker `a` goes before the friend `b` it is in the way of: nearer its goal, or as near and first in the list. */
  const ahead = (a: UnitEntity, b: UnitEntity) =>
    a.path!.length - b.path!.length || rank.get(a)! - rank.get(b)!;
  /** Whether the next step of the walker `b` is onto cells of `e`. */
  const steppingOn = (b: UnitEntity, e: UnitEntity) => {
    const mine = new Set(cellsOf(e, cellOf(rules, e.position!)).map(key));
    return cellsOf(b, b.path![0]).some((c) => mine.has(key(c)));
  };
  /**
   * Has the walker `y`, in the way of the friend `p` that is in its own way,
   * step aside for it (see `asideFor`), back onto its cell once `p` is past
   * and on along its path. False when it is fighting, striking or holding
   * its post, or has no room.
   */
  const giveWay = (y: UnitEntity, p: UnitEntity): boolean => {
    if (y.target || y.strike || y.hold) return false;
    const c = asideFor(y, p);
    if (!c) return false;
    const at = cellOf(rules, y.position!);
    y.path = [c, at, ...y.path!];
    y.stepBack = at;
    y.makingWayFor = p;
    y.held = false;
    y.stuck = false;
    y.waiting = 0;
    return true;
  };

  /**
   * Whether the walker `w`, stepping onto `next` (its next cells), and the
   * friend `b` in its way want each other's cells and can trade them: `b`
   * walks too, its next step is onto `w`'s cells, and after both steps they
   * share no cell (so in practice two one-cell units). Then both step at
   * once instead of one going round the other.
   */
  const swaps = (w: UnitEntity, b: UnitEntity, next: Point[]): boolean => {
    if (b.unit?.side !== w.unit!.side || !b.path?.length) return false;
    const mine = new Set(cellsOf(w, cellOf(rules, w.position!)).map(key));
    const theirs = cellsOf(b, b.path[0]).map(key);
    const ahead = new Set(next.map(key));
    return theirs.some((k) => mine.has(k)) && !theirs.some((k) => ahead.has(k));
  };

  for (const e of units) {
    const u = e.unit;
    if (e.avoid) {
      for (const a of e.avoid) a.ttl -= dt;
      e.avoid = e.avoid.filter((a) => a.ttl > 0);
      if (!e.avoid.length) e.avoid = undefined;
    }
    // Fighting or running, it no longer keeps to the pace of its group.
    if (e.target || e.flee) e.pace = undefined;
    if (e.flee && !e.path?.length) {
      if (!canSearch(budget)) {
        u.moving = false;
        continue;
      }
      // Run straight away from the threat, to the nearest open cell there.
      const c = cellOf(rules, e.position);
      const dx = e.position.x - e.flee.x;
      const dy = e.position.y - e.flee.y;
      const n = Math.hypot(dx, dy) || 1;
      const clamp = (v: number) =>
        Math.max(0, Math.min(size - 1, Math.round(v)));
      const goal = nearestPassable(passable, {
        x: clamp(c.x + (dx / n) * rules.fleeCells),
        y: clamp(c.y + (dy / n) * rules.fleeCells),
      });
      e.path =
        (goal &&
          findPath(freeFor(e), size, c, goal, undefined, doorway, budget)) ||
        undefined;
      e.flee = undefined;
      // Once there it stands idle and its stance decides again.
      e.forcedMove = !!e.path;
    }
    if (e.target) {
      const t = e.target.position!;
      u.dir = directionFor(t.x - e.position.x, t.y - e.position.y, u.dir);
      const inReach = dist(e.position, t) <= reach(e, rules, e.target);
      const blocked = inReach && !e.cooldown && shotBlocked(e, rules, e.target);
      if (!blocked && (inReach || e.hold)) {
        e.path = undefined;
        u.moving = false;
        continue;
      }
      e.repathIn = (e.repathIn ?? 0) - dt;
      if ((!e.path?.length || e.repathIn <= 0) && canSearch(budget)) {
        e.repathIn = 0.8 + Math.random() * 0.4;
        // A bounded search: chasing is local, and a full-grid search per unit
        // per repath makes big fights lag.
        e.path =
          findPath(
            freeFor(e),
            size,
            cellOf(rules, e.position),
            cellOf(rules, t),
            rules.chaseNodes,
            doorway,
            budget
          ) ?? undefined;
        if (!e.path && !e.forcedMove) {
          // Unreachable (up a tower, behind walls): leave it alone for a while.
          (e.avoid ??= []).push({ target: e.target, ttl: AVOID_SECONDS });
          e.target = undefined;
        }
      }
    }
    if (!e.path?.length) {
      u.moving = false;
      // Its walk is over (or given up): a queued leg starts afresh.
      e.waitedForRoom = undefined;
      let leg = e.target ? undefined : e.route?.shift();
      // An attack leg: take on the enemy, or skip it if it is already dead.
      while (leg?.target && !alive(leg.target)) leg = e.route?.shift();
      if (leg?.target) {
        e.target = leg.target;
        e.ordered = true;
        e.forcedMove = false;
        e.attackMove = false;
        if (!e.route?.length) e.route = undefined;
        continue;
      }
      if (leg && !canSearch(budget)) {
        // No search left this frame: try the leg again next frame.
        e.route = [leg, ...(e.route ?? [])];
        continue;
      }
      if (leg) {
        e.path =
          findPath(
            freeFor(e),
            size,
            cellOf(rules, e.position),
            leg,
            undefined,
            doorway,
            budget
          ) ?? undefined;
        if (e.path) {
          e.forcedMove = true;
          continue;
        }
      }
      if (!e.route?.length) e.route = undefined;
      e.stepBack = undefined;
      e.makingWayFor = undefined;
      // The group's walk is over: on its own again it walks at its own speed.
      if (!e.route && !e.patrol) e.pace = undefined;
      if (e.forcedMove) {
        e.forcedMove = false;
        e.attackMove = false;
      }
      // Idle on a cell to keep clear (a gateway), it walks on to the nearest
      // free cell off it.
      const at = cellOf(rules, e.position);
      if (!e.patrol && !e.target && !e.strike && !e.hold && !clearAt(e, at)) {
        e.waiting = Math.max(0, (e.waiting ?? 0) - dt);
        if (e.waiting > 0 || !canSearch(budget)) continue;
        const ground = (x: number, y: number) =>
          cellsOf(e, { x, y }).every((k) => inGrid(k) && passable(k.x, k.y));
        const off = nearestReachable(
          ground,
          size,
          at,
          (x, y) => clearAt(e, { x, y }) && freeFor(e)(x, y),
          rules.chaseNodes,
          doorway,
          budget
        );
        e.path =
          (off &&
            findPath(
              freeFor(e),
              size,
              at,
              off,
              rules.chaseNodes,
              doorway,
              budget
            )) ||
          undefined;
        if (!e.path) e.waiting = rules.retryFrames.shut * rules.frameSeconds;
        continue;
      }
      if (e.patrol && !e.target && canSearch(budget)) {
        const [a, b] = e.patrol;
        e.patrol = [b, a];
        e.path =
          findPath(
            freeFor(e),
            size,
            cellOf(rules, e.position),
            b,
            undefined,
            doorway,
            budget
          ) ?? undefined;
      }
      continue;
    }
    const next = e.path[0];
    const nextCells = cellsOf(e, next);
    const home = e.stepBack;
    const returning = !!home && next.x === home.x && next.y === home.y;
    // Back from stepping aside, it waits till the friend it made way for
    // does not want its cell for its next steps.
    const owed = returning ? e.makingWayFor : undefined;
    if (owed && alive(owed) && owed.path?.length) {
      const mine = new Set(nextCells.map(key));
      const wanted = owed.path
        .slice(0, RETURN_AHEAD)
        .some((p) => cellsOf(owed, p).some((c) => mine.has(key(c))));
      if (wanted) {
        u.moving = false;
        e.held = true;
        continue;
      }
    }
    const holders = new Set(
      nextCells.map((c) => (inGrid(c) ? occupied.get(key(c)) : undefined))
    );
    holders.delete(undefined);
    holders.delete(e);
    const ground = nextCells.every((c) => inGrid(c) && passable(c.x, c.y));
    const [first] = holders;
    const blocker =
      first && holders.size === 1 && ground && swaps(e, first, nextCells)
        ? undefined
        : first;
    if (blocker || !ground) {
      u.moving = false;
      e.held = true;
      const walkingOn =
        blocker?.unit?.side === u.side &&
        !!blocker.path?.length &&
        !blocker.held;
      if (returning && !walkingOn) {
        // Back from stepping aside, its cell is taken by a unit that stopped
        // there: it gives up going back, and stays where it stands unless it
        // has further to go.
        e.stepBack = undefined;
        e.makingWayFor = undefined;
        if (e.path.length === 1) {
          e.path = [];
          e.held = false;
          continue;
        }
      }
      if (walkingOn) {
        e.waiting = 0;
        continue;
      }
      if (blocker && ground && makeWay(blocker, e)) {
        // It waits for the friend to clear the way, as for one walking on.
        e.waiting = 0;
        continue;
      }
      e.waiting = Math.max(0, (e.waiting ?? 0) - dt);
      if (e.waiting > 0 || !canSearch(budget)) continue;
      const goal = e.path[e.path.length - 1];
      const way =
        !e.target && !e.strike
          ? wayOn(e, goal)
          : (findPath(
              freeFor(e),
              size,
              cellOf(rules, e.position),
              goal,
              rules.chaseNodes * 2,
              doorway,
              budget
            ) ?? undefined);
      // Two friends that each step onto the other, neither with a way round:
      // the one nearer its goal goes first, the other steps aside for it.
      const facing =
        typeof way === 'number' &&
        ground &&
        [...holders].find(
          (h) =>
            h!.unit?.side === u.side && h!.path?.length && steppingOn(h!, e)
        );
      if (facing) {
        const [first, other] = ahead(e, facing) < 0 ? [e, facing] : [facing, e];
        if (giveWay(other, first)) {
          e.waiting = 0;
          continue;
        }
      }
      e.stuck = typeof way === 'number';
      if (typeof way === 'number') {
        // It keeps its order, and walks on if the next cell of its path clears first.
        e.waiting = way * rules.frameSeconds;
        continue;
      }
      e.path = way;
      // On its new way it counts as walking on, so the other one waits.
      e.held = false;
      continue;
    }
    e.waiting = 0;
    e.held = false;
    e.stuck = false;
    e.waitedForRoom = undefined;
    if (returning) {
      e.stepBack = undefined;
      e.makingWayFor = undefined;
    }
    for (const c of nextCells) occupied.set(key(c), e); // reserve
    u.moving = true;
    const t = cellCentre(rules, next);
    const dx = t.x - e.position.x;
    const dy = t.y - e.position.y;
    const d = Math.hypot(dx, dy);
    const step = Math.min(rules.walkSpeed(e), e.pace ?? Infinity) * dt;
    u.dir = directionFor(dx, dy, u.dir);
    if (d <= step) {
      e.position.x = t.x;
      e.position.y = t.y;
      e.path.shift();
    } else {
      e.position.x += (dx / d) * step;
      e.position.y += (dy / d) * step;
    }
  }
}

/**
 * Something sound- or effect-worthy that happened during a combat step: a
 * melee blow, a shot fired, a shot landing, a weapon that killed its own
 * user, or a death.
 */
export interface UnitEvent {
  kind: 'melee' | 'fire' | 'land' | 'misfire' | 'death';
  /** Type of the unit that acted (for a landing, the shooter; -1 if unknown). */
  type: number;
  x: number;
  y: number;
  /** For a shot fired: the shooter's facing, 0..7. */
  dir?: number;
  /** For a shot fired or landing: how the shot looks. */
  shot?: ProjectileKind;
  /** For a landing aimed at a structure: the damage it does to one there. */
  strike?: number;
  /** For a death: the unit credited with the kill, if it is still alive. */
  killer?: UnitEntity;
}

/**
 * Where a miss aimed at `aim` lands: up to `missScatterCells` whole cells off
 * on each axis, picked at random, and kept on the map.
 */
export function missLanding(
  aim: Point,
  rules: UnitRules,
  rand: () => number = Math.random
): Point {
  const n = rules.missScatterCells;
  const off = () => (Math.floor(rand() * (2 * n + 1)) - n) * rules.cellPx;
  const lo = rules.cellPx / 2;
  const hi = rules.gridSize * rules.cellPx - rules.cellPx / 2;
  const clamp = (v: number) => Math.max(lo, Math.min(hi, v));
  return { x: clamp(aim.x + off()), y: clamp(aim.y + off()) };
}

/**
 * Starts a unit's attack: it has to reload, its attack animation plays and
 * the blow or shot is reported. Returns how its shots look.
 */
export function startAttack(
  e: UnitEntity,
  rules: UnitRules,
  events?: UnitEvent[],
  melee = false
): ProjectileKind | undefined {
  const { reload } = e.stats!;
  const range = melee ? 0 : e.stats!.range;
  e.cooldown = reload;
  e.unit!.anim = Anim.Attack;
  e.unit!.animTime = 0;
  const shot = range ? rules.projectileKind(e.unit!.type) : undefined;
  events?.push({
    kind: range ? 'fire' : 'melee',
    type: e.unit!.type,
    x: e.position!.x,
    y: e.position!.y,
    ...(range ? { dir: e.unit!.dir, shot } : {}),
  });
  return shot;
}

/** Rolls whether a unit about to attack dies by its own weapon instead, and has it die. */
export function misfire(
  e: UnitEntity,
  rules: UnitRules,
  rand: () => number,
  events?: UnitEvent[]
): boolean {
  if (!rules.misfires(e, rand)) return false;
  e.cooldown = e.stats!.reload;
  events?.push({ kind: 'misfire', type: e.unit!.type, ...e.position! });
  hit(e, e.health!.hp, rules, undefined, events);
  return true;
}

/**
 * Attacks when in reach and reloaded: melee hits land at once, ranged units
 * fire a projectile that flies for `flightSeconds` whatever the distance.
 * Accuracy is the hit chance in percent; a shooter on low ground firing over
 * a wall hits less often. A ranged miss still flies, to a point near the
 * target (`missLanding`), and does no harm.
 */
export function combatSystem(
  world: World<UnitEntity>,
  dt: number,
  rules: UnitRules,
  rand: () => number = Math.random,
  events?: UnitEvent[]
): void {
  for (const e of world.with('unit', 'position', 'stats', 'health')) {
    if (!alive(e)) continue;
    e.cooldown = Math.max(0, (e.cooldown ?? 0) - dt);
    const t = e.target;
    if (!t || !alive(t) || e.unit.moving) continue;
    // A unit the rules keep to the cells next to it hits what it finds there
    // in melee, whatever its weapon; one the player ordered at a target uses
    // its weapon.
    const melee = fightsInMelee(e, rules);
    const distance = dist(e.position, t.position!);
    const range = reach(e, rules, t);
    if (distance > range || e.cooldown > 0) continue;
    // A shot the terrain stops is not fired: the movement walks the unit on.
    if (shotBlocked(e, rules, t)) continue;
    if (!melee && misfire(e, rules, rand, events)) continue;
    const shot = startAttack(e, rules, events, melee);
    let acc = e.stats.accuracy || rules.defaultAccuracy;
    if (!melee) acc *= rules.shotAccuracyFactor?.(e, distance, range) ?? 1;
    if (
      !melee &&
      !isElevated(e, rules) &&
      wallBetween(e.position, t.position!, rules)
    ) {
      acc *= rules.coverAccuracyFactor;
    }
    const hits = rand() * 100 < acc;
    if (!melee) {
      world.add({
        projectile: {
          from: { ...e.position },
          to: hits ? { ...t.position! } : missLanding(t.position!, rules, rand),
          t: 0,
          duration: rules.flightSeconds,
          target: hits ? t : undefined,
          damage: hits ? rules.damage(e, t, rand) : 0,
          by: e,
          kind: shot,
          dir: e.unit.dir,
        },
      });
    } else if (hits) {
      hit(t, rules.damage(e, t, rand, melee), rules, e, events);
    }
  }
  for (const p of world.with('projectile')) {
    const pr = p.projectile;
    pr.t += dt;
    if (pr.t < pr.duration) continue;
    events?.push({
      kind: 'land',
      type: pr.by?.unit?.type ?? -1,
      x: pr.to.x,
      y: pr.to.y,
      shot: pr.kind,
      ...(pr.strike === undefined ? {} : { strike: pr.strike }),
    });
    if (pr.target && alive(pr.target)) {
      hit(pr.target, pr.damage, rules, pr.by, events, true);
    }
    world.remove(p);
  }
}

/**
 * Applies `dmg` to `t`: it dies at 0 hit points, otherwise it may flee or
 * turn on `by` (a ranged hit credits the kill but leaves nobody to turn on).
 * Units the rules call invulnerable are left alone.
 */
export function hit(
  t: UnitEntity,
  dmg: number,
  rules: UnitRules,
  by?: UnitEntity,
  events?: UnitEvent[],
  ranged = false
): void {
  if (rules.invulnerable?.(t)) return;
  t.health!.hp -= dmg;
  const shooter = by;
  // A bolt from afar credits the kill, but leaves nobody to turn on.
  if (ranged) by = undefined;
  if (t.health!.hp <= 0) {
    const killer = shooter && alive(shooter) ? shooter : undefined;
    if (killer) killer.kills = (killer.kills ?? 0) + 1;
    events?.push({
      kind: 'death',
      type: t.unit!.type,
      x: t.position!.x,
      y: t.position!.y,
      killer,
    });
    t.dying = rules.animation.dieSeconds;
    t.unit!.anim = Anim.Die;
    t.unit!.animTime = 0;
    t.path = undefined;
    t.target = undefined;
    t.strike = undefined;
    t.selected = false;
    return;
  }
  if (t.hold) return;
  // Hit while not under orders: a stance that flees when hit runs, the others
  // turn on an attacker they can fight; any stance breaks once health drops below its
  // break point.
  const underOrders = t.forcedMove || !!t.strike;
  const flees = rules.stances[stanceOf(t)].fleesWhenHit;
  if (
    (by && flees && !underOrders) ||
    t.health!.hp < t.health!.max * breakPoint(t, rules)
  ) {
    const from = by?.position ?? t.target?.position;
    if (from) {
      t.flee = { ...from };
      t.target = undefined;
      t.strike = undefined;
      t.path = undefined;
      t.forcedMove = false;
    }
  } else if (
    by &&
    !underOrders &&
    (!t.target || !t.ordered) &&
    rules.canAttack(t, by)
  ) {
    t.target = by;
    t.ordered = false;
    t.path = undefined;
  }
}

/** Whether a unit still has something to attack: a living target or a structure. */
const stillAttacking = (e: UnitEntity): boolean =>
  !!e.strike || (!!e.target && alive(e.target));

/**
 * Advances sprite animations. An attack plays once and goes back to
 * standing, unless its type holds it (`AnimationRules.attackOf`). A
 * finished death animation leaves the corpse on its last frame for
 * `corpseSeconds` (forever when that is `Infinity`), then removes the unit
 * from the world (after `onRemove`, so the renderer can destroy its view).
 */
export function animationSystem(
  world: World<UnitEntity>,
  dt: number,
  rules: UnitRules,
  framesOf: (type: number, anim: Anim) => number,
  onRemove: (e: UnitEntity) => void
): void {
  const a = rules.animation;
  for (const e of world.with('unit')) {
    const u = e.unit;
    if (e.dying !== undefined) {
      e.dying -= dt;
      u.animTime += dt;
      const n = framesOf(u.type, Anim.Die) || 1;
      u.frame = Math.min(n - 1, Math.floor((u.animTime / a.dieSeconds) * n));
      if (e.dying <= -a.corpseSeconds) {
        onRemove(e);
        world.remove(e);
      }
      continue;
    }
    if (u.anim === Anim.Attack) {
      const own = a.attackOf?.(u.type);
      const held = !!own?.hold && !u.moving && stillAttacking(e);
      if (!own?.hold || held) {
        u.animTime += dt;
        const n = framesOf(u.type, Anim.Attack) || 1;
        const f = Math.floor(u.animTime * (own?.fps ?? a.attackFps));
        if (f < n || held) {
          u.frame = Math.min(f, n - 1);
          continue;
        }
      }
      u.animTime = 0;
    }
    u.anim = Anim.Walk;
    if (!u.moving) {
      u.frame = 0;
      continue;
    }
    u.animTime += dt;
    u.frame =
      Math.floor(u.animTime * a.walkFps) % (framesOf(u.type, Anim.Walk) || 1);
  }
}

/** Living units of one side. */
export const sideCount = (world: World<UnitEntity>, side: 0 | 1): number =>
  [...world.with('unit', 'health')].filter(
    (e) => e.unit.side === side && alive(e)
  ).length;
