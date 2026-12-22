import { Anim, type UnitEntity, type UnitStats } from '~/engine/units/entity';
import { OPEN_TERRAIN, type UnitRules } from '~/engine/units/rules';

/**
 * Unit rules for engine tests: 20 px cells on a 256-cell grid, with the
 * shape (not necessarily the numbers) of a real game's rules, so the engine
 * is tested without importing a game.
 */
export function testUnitRules(overrides: Partial<UnitRules> = {}): UnitRules {
  return {
    cellPx: 20,
    gridSize: 256,
    meleeReach: 32,
    detectCells: (e) => e.stats!.sight,
    canAttack: () => true,
    scanFrames: 16,
    frameSeconds: 0.05,
    chaseNodes: 6000,
    retryFrames: { boxedIn: 11, shut: 100 },
    elevatedReachBonus: () => 4,
    coverAccuracyFactor: 0.5,
    defaultAccuracy: 85,
    stances: {
      coward: {
        leashFactor: 1.6,
        breakPoint: 0.75,
        fleesWhenHit: true,
      },
      normal: {
        leashFactor: 1.6,
        breakPoint: 0.25,
        fleesWhenHit: false,
      },
      berserk: {
        leashFactor: Infinity,
        breakPoint: 0,
        fleesWhenHit: false,
      },
    },
    footprint: (type) => (type >= 3 ? 2 : 1),
    walkSpeed: (e) => 12 + e.stats!.speed * 5,
    damage: (a, d) => Math.max(1, a.stats!.attack - d.stats!.defence),
    flightSeconds: 0.4,
    projectileKind: (type) => (type === 1 ? 'bolt' : undefined),
    misfires: () => false,
    missScatterCells: 1,
    fleeCells: 10,
    animation: {
      walkFps: 10,
      attackFps: 12,
      dieSeconds: 0.6,
      corpseSeconds: 1.5,
    },
    terrain: OPEN_TERRAIN,
    ...overrides,
  };
}

/** A one-cell melee unit of `side` at pixel (x, y) with 20 hit points that spots enemies 9 cells off. */
export function testUnit(
  side: 0 | 1,
  x: number,
  y: number,
  stats: Partial<UnitStats> = {},
  extra: Partial<UnitEntity> = {}
): UnitEntity {
  return {
    position: { x, y },
    unit: {
      type: 0,
      side,
      dir: 0,
      frame: 0,
      anim: Anim.Walk,
      animTime: 0,
      moving: false,
    },
    stats: {
      hp: 20,
      attack: 5,
      accuracy: 100,
      defence: 2,
      range: 0,
      speed: 5,
      reload: 1,
      sight: 9,
      ...stats,
    },
    health: { hp: stats.hp ?? 20, max: stats.hp ?? 20 },
    ...extra,
  };
}
