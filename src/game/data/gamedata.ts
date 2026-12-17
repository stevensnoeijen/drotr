/**
 * Shape of `gamedata.json`, which the asset pipeline (`npm run assets`,
 * `scripts/assets/exe/gamedata.ts`) extracts from DRACULA.EXE. Every field
 * cites the EXE table or function it comes from there.
 */

/** A [base, upgraded] pair from the unit tables. */
export type Pair = [number, number];

/**
 * A building placement (FUN_00414790 -> FUN_0040f1b0): kind 0 bridge, 1 tower,
 * 2 fortification, 3 stronghold; (x, y) is its top-left tile on the county
 * map and `src` its template rect [x0, y0, x1, y1) in BUILDING.MAP tiles.
 */
export interface Building {
  county: number;
  kind: number;
  style: number;
  x: number;
  y: number;
  src: [number, number, number, number];
}

export interface CountyData {
  id: number;
  name: string;
  map: string;
  income: { gold: number; material: number; men: number; food: number };
  neighbours: number[];
  /**
   * Army entry cell per neighbour id, as [row, col] in the 256x256 cell grid
   * (FUN_00424e61); a side the EXE leaves unset is null.
   */
  entries: Record<string, [number | null, number | null]>;
  /** Garrison camp spots as [x, y] cells (FUN_00414db0); the field army waits here rather than in the castle. */
  camps: Pair[];
  /**
   * How many of `camps` belong to each of the four camp classes (FUN_00414db0 record +0..+0xc), in order: the
   * camps list class 0 first. A garrison weights a camp 1, 2, 4 or 6 by its class (FUN_0041a110).
   */
  campClasses: [number, number, number, number];
  /** Council map piece: offset on the province map and source rect in COUNCIL.ART (FUN_00415550). */
  piece: { dx: number; dy: number; y: number; w: number; h: number };
}

export type UnitTable =
  | 'buildTime'
  | 'attack'
  | 'accuracy'
  | 'defence'
  | 'hp'
  | 'speed'
  | 'statA'
  | 'statB'
  | 'range'
  | 'costGold'
  | 'costMen'
  | 'costMaterial'
  | 'upkeep'
  | 'barAttack'
  | 'barAccuracy'
  | 'barDefence'
  | 'barHp'
  | 'barSpeed'
  | 'barRange';

export interface GameData {
  startYear: number;
  buildings: Building[];
  /** Every placeable architecture (kind 0 bridge, 1 tower, 2 fortification, 3 stronghold) with its BUILDING.MAP rect. */
  styles: {
    kind: number;
    style: number;
    src: [number, number, number, number];
  }[];
  /** Where the EXE lets buildings stand: sites[county][kind][style][site number] = [x, y] tiles. */
  sites: [number, number][][][][];
  counties: CountyData[];
  arrows: {
    from: number;
    to: number;
    x: number;
    y: number;
    dir: number | null;
  }[];
  /** Per unit type, [base, upgraded]. */
  units: Record<UnitTable, Pair[]>;
  /** What the Sultan's weekly moves read from the EXE (FUN_0043e7e7). */
  sultan: {
    /**
     * Garrison points per county (0x48eb60, 12 x i32) a Sultan county that borders one of ours is topped up
     * towards (FUN_0043e597).
     */
    garrisonTarget: number[];
  };
  text: { help: string[]; events: string[]; credits: string[] };
}

/**
 * Where a unit type's frames are in BATTLE.ART (`unit-sprites.json`, from the
 * literal initialiser FUN_00454a00, drawn by FUN_00454f20). Frames are square,
 * `size` px; frame f of direction d of a state starts at
 * (base[side][0] + size * f, base[side][1] + size * d).
 */
export interface UnitSpriteState {
  frames: number;
  /** Top-left of the state's frame grid per side. */
  base: [number, number][];
}
export interface UnitSpriteType {
  type: number;
  size: number;
  /** Anchor offset in px. */
  offset: number;
  /** Walk, attack and die. */
  states: UnitSpriteState[];
}

/** Trainable unit kinds = indices into the unit tables (training order in FUN_00433192). */
export const KINDS = [0, 1, 3, 5, 6, 7, 8] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_NAMES: Record<Kind, string> = {
  0: 'Swordsmen',
  1: 'Crossbowmen',
  3: 'Knights',
  5: 'Juggernaut',
  6: 'Catapult',
  7: 'Cannon',
  8: 'Spies',
};
/** "Train five swordsmen", "Train five crossbowsoldiers", the rest train one (strings at 0x491578..). */
export const BATCH: Record<Kind, number> = {
  0: 5,
  1: 5,
  3: 1,
  5: 1,
  6: 1,
  7: 1,
  8: 1,
};
/** The kinds that fight on the battle map (spies do not). */
export const BATTLE_KINDS: Kind[] = [0, 1, 3, 5, 6, 7];
