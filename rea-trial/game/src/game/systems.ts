import type { World } from 'miniplex';
import { CELL_GRID, CELL_PX } from '../formats/map';
import { findPath, nearestPassable, type Passable } from './pathfinding';
import { Anim, directionFor, type Entity, type UnitSpriteType } from './world';

const cellOf = (p: { x: number; y: number }) => ({ x: Math.floor(p.x / CELL_PX), y: Math.floor(p.y / CELL_PX) });
const cellCentre = (c: { x: number; y: number }) => ({ x: c.x * CELL_PX + CELL_PX / 2, y: c.y * CELL_PX + CELL_PX / 2 });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
export const alive = (e: Entity) => !!e.health && e.health.hp > 0 && e.dying === undefined;
const MELEE = CELL_PX * 1.6;
/**
 * Standing in a building (cell flag 0x100000: a tower top or wall walk) helps ranged units, as the EXE does it:
 * target scan radius +4 cells (FUN_00456df0: range*2+6 instead of +2), sight +2 tiles (FUN_004571c0); and a shooter on
 * open ground whose line of fire crosses a wall cell (0x80000) hits half as often, tower shooters exempt (FUN_0045a520).
 */
export const TOWER_REACH_BONUS = 4;
export interface Terrain { elevated(cx: number, cy: number): boolean; wall(cx: number, cy: number): boolean }
let terrain: Terrain = { elevated: () => false, wall: () => false };
export const setTerrain = (t: Terrain) => { terrain = t; };
export const isElevated = (e: Entity) => terrain.elevated(Math.floor(e.position!.x / CELL_PX), Math.floor(e.position!.y / CELL_PX));
/** Does the straight cell line from a to b (the EXE steps both axes toward the target) cross a wall cell? */
export function wallBetween(a: { x: number; y: number }, b: { x: number; y: number }) {
  let x = Math.floor(a.x / CELL_PX), y = Math.floor(a.y / CELL_PX); const tx = Math.floor(b.x / CELL_PX), ty = Math.floor(b.y / CELL_PX);
  while (x !== tx || y !== ty) { if (terrain.wall(x, y)) return true; x += Math.sign(tx - x); y += Math.sign(ty - y); }
  return false;
}
export const reach = (e: Entity) => (e.stats!.range ? (e.stats!.range + (isElevated(e) ? TOWER_REACH_BONUS : 0)) * CELL_PX : MELEE);
export const SIGHT = 9 * CELL_PX;
/** A* node budget for chasing a target (a full 256x256 search is 65536 nodes). */
const CHASE_NODES = 6000;

/**
 * Stances (unit field +0x14, set by the C / N / B buttons in FUN_0044ba30: 0 coward, 1 normal, 2 berserk).
 * How far an idle unit looks for a fight and how far it chases before giving up. Normal is the default.
 * The EXE's idle scan was not recovered; these distances are a design choice built around its behaviour:
 * cowards never go looking (they only shoot what is already in reach), berserkers look further and never let go.
 */
export const stanceOf = (e: Entity) => e.mind ?? 'normal';
export const engageRange = (e: Entity) => { const m = stanceOf(e);
  return m === 'coward' ? reach(e) : Math.max(m === 'berserk' ? SIGHT * 1.5 : SIGHT, reach(e)); };
const leash = (e: Entity) => (stanceOf(e) === 'berserk' ? Infinity : engageRange(e) * 1.6);
/** Health share below which a hit unit breaks and runs (FUN_0045b4d0): coward 75%, normal 25%, berserk never. */
export const breakPoint = (e: Entity) => ({ coward: 0.75, normal: 0.25, berserk: 0 })[stanceOf(e)];

/** Pick targets: idle units engage the nearest enemy within their stance's engage range and walk up to it. */
export function targetingSystem(world: World<Entity>) {
  const units = [...world.with('unit', 'position', 'stats', 'health')].filter(alive);
  for (const e of units) {
    if (e.target && !alive(e.target)) e.target = undefined;
    // an auto-acquired target that ran too far is dropped (berserkers chase forever); player-given targets are kept
    if (e.target && !e.ordered && !e.hold && dist(e.position, e.target.position!) > leash(e)) { e.target = undefined; e.path = undefined; }
    if (e.target || (e.forcedMove && !e.attackMove) || e.leaving || e.flee) continue;
    let best: Entity | undefined, bd = Infinity;
    for (const o of units) if (o.unit.side !== e.unit.side && !e.avoid?.some((a) => a.target === o)) { const d = dist(e.position, o.position); if (d < bd) { bd = d; best = o; } }
    if (best && bd <= (e.hold ? Math.max(SIGHT, reach(e)) : engageRange(e))) { e.target = best; e.ordered = false; e.path = undefined; }
  }
}

/**
 * Walk along paths; chase targets until within reach. One unit per 20px cell (the EXE keeps a per-cell unit
 * occupancy in the low bits of the cell grid): a unit reserves the next cell before entering it, waits if another
 * unit holds it, and after a short wait re-routes around occupied cells.
 */
export function movementSystem(world: World<Entity>, dt: number, passable: Passable, doorway?: Passable) {
  const units = [...world.with('position', 'unit', 'stats')].filter(alive);
  const occupied = new Map<number, Entity>();
  const key = (c: { x: number; y: number }) => c.x * CELL_GRID + c.y;
  for (const e of units) for (const c of footprint(e, cellOf(e.position))) occupied.set(key(c), e);
  const cellFree = (e: Entity, x: number, y: number) => x >= 0 && y >= 0 && x < CELL_GRID && y < CELL_GRID && passable(x, y) && (!occupied.has(x * CELL_GRID + y) || occupied.get(x * CELL_GRID + y) === e);
  const freeFor = (e: Entity) => (x: number, y: number) => footprint(e, { x, y }).every((c) => cellFree(e, c.x, c.y));
  for (const e of units) {
    const u = e.unit;
    if (e.avoid) { for (const a of e.avoid) a.ttl -= dt; e.avoid = e.avoid.filter((a) => a.ttl > 0); if (!e.avoid.length) e.avoid = undefined; }
    if (e.flee && !e.path?.length) { // run ~10 cells straight away from the threat, to the nearest open cell there
      const c = cellOf(e.position), dx = e.position.x - e.flee.x, dy = e.position.y - e.flee.y, n = Math.hypot(dx, dy) || 1;
      const goal = nearestPassable(passable, { x: Math.max(0, Math.min(CELL_GRID - 1, Math.round(c.x + (dx / n) * 10))), y: Math.max(0, Math.min(CELL_GRID - 1, Math.round(c.y + (dy / n) * 10))) });
      e.path = (goal && findPath(freeFor(e), CELL_GRID, c, goal, undefined, doorway)) || undefined;
      e.flee = undefined; e.forcedMove = !!e.path; // once there it stands idle and its stance decides again
    }
    if (e.target) {
      const d = dist(e.position, e.target.position!);
      u.dir = directionFor(e.target.position!.x - e.position.x, e.target.position!.y - e.position.y, u.dir);
      if (d <= reach(e) || e.hold) { e.path = undefined; u.moving = false; continue; }
      e.repathIn = (e.repathIn ?? 0) - dt;
      if (!e.path?.length || e.repathIn <= 0) {
        e.repathIn = 0.8 + Math.random() * 0.4;
        // bounded search: chasing is local, and a full-grid search per unit per repath is what made tower fights lag
        e.path = findPath(freeFor(e), CELL_GRID, cellOf(e.position), cellOf(e.target.position!), CHASE_NODES, doorway) ?? undefined;
        if (!e.path && !e.forcedMove) { // unreachable (e.g. up a tower, behind walls): give up and leave it alone for a while
          (e.avoid ??= []).push({ target: e.target, ttl: 4 }); e.target = undefined; }
      }
    }
    if (!e.path?.length) {
      u.moving = false; if (e.forcedMove) { e.forcedMove = false; e.attackMove = false; }
      if (e.patrol && !e.target) { const [a, b] = e.patrol; e.patrol = [b, a]; e.path = findPath(freeFor(e), CELL_GRID, cellOf(e.position), b, undefined, doorway) ?? undefined; }
      continue;
    }
    const next = e.path[0];
    const blocker = footprint(e, next).map((c) => occupied.get(key(c))).find((h) => h && h !== e);
    if (blocker || !footprint(e, next).every((c) => passable(c.x, c.y))) {
      u.moving = false; e.waiting = (e.waiting ?? 0) + dt;
      if (e.waiting > 0.5) { // re-route around the blocking unit; drop the order if the goal itself is taken
        e.waiting = 0; const goal = e.path[e.path.length - 1];
        e.path = findPath(freeFor(e), CELL_GRID, cellOf(e.position), goal, CHASE_NODES * 2, doorway) ?? undefined;
      }
      continue;
    }
    e.waiting = 0; for (const c of footprint(e, next)) occupied.set(key(c), e); // reserve
    u.moving = true;
    const t = cellCentre(next); const dx = t.x - e.position.x, dy = t.y - e.position.y;
    const d = Math.hypot(dx, dy), step = (12 + e.stats.speed * 5) * dt * (e.health && e.health.hp < e.health.max * 0.35 ? 0.5 : 1); // "seriously injured (hitpoints red) walk slowly"
    u.dir = directionFor(dx, dy, u.dir);
    if (d <= step) { e.position.x = t.x; e.position.y = t.y; e.path.shift(); }
    else { e.position.x += (dx / d) * step; e.position.y += (dy / d) * step; }
  }
}

/** Cells a unit covers: swordsmen and crossbowmen one cell, knights and siege engines (types 3..7) a 2x2 block
 *  (FUN_00456510 marks 4 occupancy cells for them; FUN_004222f0 checks all of them before a step). */
export function footprint(e: Entity, c: { x: number; y: number }) {
  return e.unit && e.unit.type >= 3 ? [c, { x: c.x + 1, y: c.y }, { x: c.x, y: c.y + 1 }, { x: c.x + 1, y: c.y + 1 }] : [c];
}

/** Damage per hit from the EXE attack/defence tables. The original formula was not recovered; this scaling is a design choice. */
export const damageOf = (attacker: Entity, defender: Entity) => {
  // berserk (FUN_00459ee0 / FUN_0045b4d0): +2 damage dealt, 2 less armour when hit
  const atk = attacker.stats!.attack + (stanceOf(attacker) === 'berserk' ? 2 / 1.5 : 0);
  const def = defender.stats!.defence - (stanceOf(defender) === 'berserk' ? 4 : 0);
  return Math.max(1, Math.round(atk * 1.5 + 1 - def / 2));
};

/** Sound-worthy things that happened during a combat step. */
export interface BattleEvent { kind: 'melee' | 'fire' | 'death' | 'veteran'; type: number; x: number; y: number }

/** Attack when in reach and reloaded: melee hits at once, ranged units fire a projectile. Accuracy is a hit chance. */
export function combatSystem(world: World<Entity>, dt: number, rand = Math.random, events?: BattleEvent[]) {
  for (const e of world.with('unit', 'position', 'stats', 'health')) {
    if (!alive(e)) continue;
    e.cooldown = Math.max(0, (e.cooldown ?? 0) - dt);
    const t = e.target; if (!t || !alive(t) || e.unit.moving) continue;
    if (dist(e.position, t.position!) > reach(e) || e.cooldown > 0) continue;
    e.cooldown = e.stats.reload; e.unit.anim = Anim.Attack; e.unit.animTime = 0;
    events?.push({ kind: e.stats.range ? 'fire' : 'melee', type: e.unit.type, x: e.position.x, y: e.position.y });
    let acc = e.stats.accuracy || 85;
    if (e.stats.range && !isElevated(e) && wallBetween(e.position, t.position!)) acc /= 2; // shooting over a wall from below
    if (rand() * 100 >= acc) continue; // miss
    if (e.stats.range) {
      const d = dist(e.position, t.position!);
      world.add({ projectile: { from: { ...e.position }, to: { ...t.position! }, t: 0, duration: Math.max(0.15, d / 400), target: t, damage: damageOf(e, t), by: e } });
    } else hit(t, damageOf(e, t), e, events);
  }
  for (const p of world.with('projectile')) {
    p.projectile.t += dt;
    if (p.projectile.t >= p.projectile.duration) { if (alive(p.projectile.target)) hit(p.projectile.target, p.projectile.damage, p.projectile.by, events, true); world.remove(p); }
  }
}

/** Kills that make a veteran (design: the EXE's threshold was not recovered). */
export const VETERAN_KILLS = 3;
function hit(t: Entity, dmg: number, by?: Entity, events?: BattleEvent[], ranged = false) {
  t.health!.hp -= dmg;
  const shooter = by; if (ranged) by = undefined; // a bolt from afar: credit the kill, but nobody to turn on
  if (t.health!.hp <= 0) {
    if (shooter && alive(shooter)) { shooter.kills = (shooter.kills ?? 0) + 1; if (shooter.kills >= VETERAN_KILLS && !shooter.veteran) { shooter.veteran = true; events?.push({ kind: 'veteran', type: shooter.unit!.type, x: shooter.position!.x, y: shooter.position!.y }); } }
    events?.push({ kind: 'death', type: t.unit!.type, x: t.position!.x, y: t.position!.y }); t.dying = 0.6; t.unit!.anim = Anim.Die; t.unit!.animTime = 0; t.path = undefined; t.target = undefined; t.selected = false; }
  else if (t.hold || t.leaving) return;
  // FUN_0045b4d0, when hit while not under orders: a coward runs ("Yeah, let's RUUUN!"), others turn on the
  // attacker ("I'm gonna kick your ass!"); any stance breaks and runs once health drops below its break point
  else if ((by && stanceOf(t) === 'coward' && !t.forcedMove) || t.health!.hp < t.health!.max * breakPoint(t)) {
    const from = by?.position ?? t.target?.position; if (from) { t.flee = { ...from }; t.target = undefined; t.path = undefined; t.forcedMove = false; }
  }
  else if (by && !t.forcedMove && (!t.target || !t.ordered)) { t.target = by; t.ordered = false; t.path = undefined; }
}

/** Advance sprite animations; finished death animations leave the world (the renderer destroys their views). */
export function animationSystem(world: World<Entity>, dt: number, sprites: Map<number, UnitSpriteType>, onRemove: (e: Entity) => void) {
  for (const e of world.with('unit')) {
    const u = e.unit; const def = sprites.get(u.type);
    if (e.dying !== undefined) {
      e.dying -= dt; u.animTime += dt;
      const n = def?.states[Anim.Die].frames || 1; u.frame = Math.min(n - 1, Math.floor((u.animTime / 0.6) * n));
      if (e.dying <= -1.5) { onRemove(e); world.remove(e); } // corpse lingers briefly
      continue;
    }
    if (u.anim === Anim.Attack) {
      u.animTime += dt; const n = def?.states[Anim.Attack].frames || 1;
      const f = Math.floor(u.animTime * 12);
      if (f >= n) { u.anim = Anim.Walk; u.animTime = 0; u.frame = 0; } else u.frame = f;
      continue;
    }
    u.anim = Anim.Walk;
    if (!u.moving) { u.frame = 0; continue; }
    u.animTime += dt; u.frame = Math.floor(u.animTime * 10) % (def?.states[Anim.Walk].frames || 1);
  }
}

export const sideCount = (world: World<Entity>, side: 0 | 1) => [...world.with('unit', 'health')].filter((e) => e.unit.side === side && alive(e)).length;
