import type { World } from 'miniplex';

import type { CameraState } from '~/engine/camera/viewport';
import type { FogGrid } from '~/engine/grid/fog';
import { alive } from '~/engine/units/entity';

import type { BattleSnapshot } from '../campaign/state';
import { LEGACY_VETERAN_BLOWS } from '../campaign/unit-condition';
import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import type { SavedStructure } from './structures';

export interface SnapshotParts {
  county: number;
  /** A visit to a county of ours, not a battle. */
  visit?: boolean;
  elapsed: number;
  world: World<BattleEntity>;
  fog: FogGrid;
  camera: CameraState;
  /** Which castle gates are open. */
  gates: boolean[];
  /** The walls, towers and gates that were hit. */
  structures: SavedStructure[];
  /** Each building's damage counter. */
  damage: Record<number, number>;
}

/**
 * A battle as it stands, for a save: the living units (where they are, their
 * health, facing, stance, post and rank), the bodies on the field, the shadow
 * of war, the camera, the gates and the hit points of the castles. Orders,
 * targets and paths are not kept.
 */
export function takeSnapshot(p: SnapshotParts): BattleSnapshot {
  return {
    county: p.county,
    ...(p.visit && { visit: true as const }),
    elapsed: p.elapsed,
    gates: p.gates,
    structures: p.structures,
    damage: p.damage,
    fog: p.fog.encode(),
    camera: p.camera,
    units: [...p.world.with('unit', 'position', 'health')]
      .filter(alive)
      .map((e) => ({
        kind: e.kind!,
        side: e.unit.side,
        x: e.position.x,
        y: e.position.y,
        hp: e.health.hp,
        dir: e.unit.dir,
        mind: e.mind,
        hold: e.hold,
        blows: e.blows,
      })),
    corpses: [...p.world.with('unit', 'position', 'health')]
      .filter((e) => e.dying !== undefined)
      .map((e) => ({
        kind: e.kind!,
        side: e.unit.side,
        x: e.position.x,
        y: e.position.y,
        dir: e.unit.dir,
      })),
  };
}

/** Where a saved unit stands again: the centre of the cell it was walking through. */
export const resumedPosition = (u: { x: number; y: number }) => ({
  x: Math.floor(u.x / CELL_PX) * CELL_PX + CELL_PX / 2,
  y: Math.floor(u.y / CELL_PX) * CELL_PX + CELL_PX / 2,
});

/** The blow counter of a saved unit; a save from before the counter has only whether it was a veteran. */
export const savedBlows = (u: { blows?: number; veteran?: boolean }): number =>
  u.blows ?? (u.veteran ? LEGACY_VETERAN_BLOWS : 0);

/** Seconds into the death animation of a body restored from a save: past its end, so it lies on its last frame. */
export const CORPSE_ANIM_TIME = 1e6;

/**
 * Whether a stored battle can go on: both sides still have a unit in it. One
 * without (taken before the armies were deployed, or written by another
 * version of the game) would end the moment it resumed, so the battle starts
 * afresh from the campaign instead. A visit has no enemies and never ends by
 * itself, so its snapshot goes on in a visit whatever it holds. A battle
 * never resumes a visit's snapshot, nor a visit a battle's.
 */
export const resumable = (
  s: Pick<BattleSnapshot, 'units' | 'visit'>,
  visit = false
) =>
  !!s.visit === visit &&
  (visit ||
    (s.units.some((u) => u.side === 0) && s.units.some((u) => u.side === 1)));
