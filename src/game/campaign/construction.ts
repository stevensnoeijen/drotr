import type { GameData } from '../data/gamedata';
import type { Building } from '../data/gamedata';
import type { GameState, Resources } from './state';

/**
 * Constructions tab (FUN_004393fe case 2 / FUN_004375fe): build a bridge, tower, fortification or stronghold in one of
 * its architectures (the BUILDING.MAP styles), placed on the county minimap; strongholds and fortifications can be
 * upgraded to a larger architecture, and damaged buildings repaired ("Select repair mode / Use minimap to start
 * repairing"). Prices, build times and the income they add are not recovered from the EXE: design values.
 */
/**
 * BUILDING.MAP kinds, as DAT_00751460 numbers them: 0 bridge, 1 tower, 2 fortification, 3 stronghold. FUN_0043579b
 * selects kind 3 with the button that FUN_004393fe labels "Build stronghold" (architecture 4) and kind 2 with "Build
 * fortification" (architecture 3), and kind 3 has the largest templates.
 */
export type BuildKind = 0 | 1 | 2 | 3;
export const BUILD_NAMES: Record<BuildKind, string> = {
  0: 'bridge',
  1: 'tower',
  2: 'fortification',
  3: 'stronghold',
};
/** Order of the EXE's buttons (DAT_0046b7dc 1..4): bridge, tower, fortification, stronghold. */
export const BUILD_ORDER: BuildKind[] = [0, 1, 2, 3];
export const BUILD_COST: Record<
  BuildKind,
  { gold: number; material: number; weeks: number; income: Partial<Resources> }
> = {
  0: { gold: 60, material: 25, weeks: 2, income: { gold: 4, material: 2 } }, // trade crosses the river
  1: { gold: 120, material: 30, weeks: 3, income: { gold: 2 } },
  2: { gold: 500, material: 120, weeks: 8, income: { gold: 10, men: 2 } },
  3: { gold: 800, material: 180, weeks: 10, income: { gold: 14, men: 3 } },
};
export const UPGRADE_SHARE = 0.6; // an upgrade costs this share of a new building
export const REPAIR_SHARE = 0.3;

export interface Construction {
  kind: BuildKind;
  style: number;
  x: number;
  y: number;
  weeks: number;
  total: number;
  mode: 'build' | 'upgrade' | 'repair';
  target?: number;
}

/** The county's buildings: the EXE's placements (FUN_00414790) followed by the ones we built. */
export const countyBuildings = (
  gd: GameData,
  s: GameState,
  county: number
): Building[] => [
  ...gd.buildings.filter((b) => b.county === county),
  ...(s.counties[county].built ?? []),
];

export const stylesOf = (gd: GameData, kind: BuildKind) =>
  gd.styles.filter((t) => t.kind === kind);
const area = (src: number[]) => (src[2] - src[0]) * (src[3] - src[1]);

export function constructionCost(kind: BuildKind, mode: Construction['mode']) {
  const c = BUILD_COST[kind];
  const f =
    mode === 'build' ? 1 : mode === 'upgrade' ? UPGRADE_SHARE : REPAIR_SHARE;
  return {
    gold: Math.round(c.gold * f),
    material: Math.round(c.material * f),
    weeks: Math.max(1, Math.round(c.weeks * f)),
  };
}

/** Next larger architecture of the same kind, for an upgrade (towers and bridges cannot be upgraded). */
export function upgradeStyle(gd: GameData, b: Building) {
  if (b.kind !== 2 && b.kind !== 3) return undefined;
  const bigger = stylesOf(gd, b.kind as BuildKind)
    .filter((t) => area(t.src) > area(b.src))
    .sort((a, c) => area(a.src) - area(c.src));
  return bigger[0];
}

/**
 * Can `style` stand with its top-left tile at (x, y)? It must fit the 128x128 tile map and not overlap another
 * building. A bridge must stand with both ends on land; anything else needs open land (no blocked cell) under it.
 */
export function canPlace(
  gd: GameData,
  s: GameState,
  county: number,
  kind: BuildKind,
  style: number,
  x: number,
  y: number,
  blocked: (cx: number, cy: number) => boolean
) {
  const st = gd.styles.find((t) => t.kind === kind && t.style === style);
  if (!st) return false;
  const w = st.src[2] - st.src[0],
    h = st.src[3] - st.src[1];
  if (x < 1 || y < 1 || x + w > 127 || y + h > 127) return false;
  for (const b of countyBuildings(gd, s, county)) {
    const bw = b.src[2] - b.src[0],
      bh = b.src[3] - b.src[1];
    if (x < b.x + bw && b.x < x + w && y < b.y + bh && b.y < y + h)
      return false;
  }
  if (kind === 0) {
    // ends of the span on land
    const horizontal = w > h;
    const ends = horizontal
      ? [
          [x - 1, y + (h >> 1)],
          [x + w, y + (h >> 1)],
        ]
      : [
          [x + (w >> 1), y - 1],
          [x + (w >> 1), y + h],
        ];
    return ends.every(
      ([tx, ty]) => !blocked(tx * 2, ty * 2) && !blocked(tx * 2 + 1, ty * 2 + 1)
    );
  }
  for (let cx = x * 2; cx < (x + w) * 2; cx++)
    for (let cy = y * 2; cy < (y + h) * 2; cy++)
      if (blocked(cx, cy)) return false;
  return true;
}

/** Start building, upgrading or repairing; pays at once. Returns the state unchanged when it cannot. */
export function startConstruction(
  gd: GameData,
  s: GameState,
  county: number,
  c: Omit<Construction, 'weeks' | 'total'>
): GameState {
  const cs = s.counties[county];
  if (cs.owner !== 'player' || cs.construction) return s;
  const cost = constructionCost(c.kind, c.mode);
  if (s.res.gold < cost.gold || s.res.material < cost.material) return s;
  const counties = [...s.counties];
  counties[county] = {
    ...cs,
    construction: { ...c, weeks: 0, total: cost.weeks },
  };
  return {
    ...s,
    counties,
    res: {
      ...s.res,
      gold: s.res.gold - cost.gold,
      material: s.res.material - cost.material,
    },
  };
}
export function cancelConstruction(s: GameState, county: number): GameState {
  const cs = s.counties[county];
  const c = cs.construction;
  if (!c) return s;
  const cost = constructionCost(c.kind, c.mode);
  const counties = [...s.counties];
  counties[county] = { ...cs, construction: undefined };
  return {
    ...s,
    counties,
    res: {
      ...s.res,
      gold: s.res.gold + cost.gold,
      material: s.res.material + cost.material,
    },
  };
}
