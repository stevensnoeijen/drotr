import type { GameData } from '../data/gamedata';
import type { Building } from '../data/gamedata';
import type { BuildingDamage, GameState, Resources } from './state';

/**
 * Constructions tab (FUN_004393fe case 2 / FUN_004375fe): build a bridge, tower, fortification or stronghold in one of
 * its architectures (the BUILDING.MAP styles) on one of the county's fixed sites; strongholds and fortifications can be
 * upgraded to a larger architecture, and damaged buildings repaired ("Select repair mode / Use minimap to start
 * repairing"). Prices, build times, the upgrade and repair formulas and the income a finished castle adds come from
 * the EXE.
 */
/**
 * BUILDING.MAP kinds, as DAT_00751460 numbers them: 0 bridge, 1 tower, 2 fortification, 3 stronghold. FUN_0043579b
 * selects kind 3 with the button that FUN_004393fe labels "Build stronghold" (architecture 4) and kind 2 with "Build
 * fortification" (architecture 3), and kind 3 has the largest templates.
 */
export type BuildKind = 0 | 1 | 2 | 3;
export const BUILD_NAMES = {
  0: 'bridge',
  1: 'tower',
  2: 'fortification',
  3: 'stronghold',
} as const satisfies Record<BuildKind, string>;
/** Order of the EXE's buttons (DAT_0046b7dc 1..4): bridge, tower, fortification, stronghold. */
export const BUILD_ORDER: BuildKind[] = [0, 1, 2, 3];

/**
 * The factor a finished new castle sets for its county's income (the double 0x48e9f0, FUN_0043ebfb): fortification
 * styles 0..2 and stronghold styles 0..5. Bridges, towers and fortification styles 3..5 set none.
 */
const INCOME_FACTOR: Partial<Record<BuildKind, readonly number[]>> = {
  2: [1.05, 1.07, 1.1],
  3: [1.2, 1.32, 1.4, 1.25, 1.35, 1.45],
};
export const incomeFactor = (
  kind: BuildKind,
  style: number
): number | undefined => INCOME_FACTOR[kind]?.[style];
/** The EXE adds this (the double 0x4691d8) before it truncates the new income, so it rounds to the nearest. */
export const INCOME_ROUNDING = 0.5;
/**
 * A county's weekly income after a new building is finished (FUN_0043ebfb): each of the four multiplied by the
 * factor, rounded (0.5 added, then truncated by __ftol).
 */
export const raisedIncome = (inc: Resources, factor: number): Resources => {
  const f = (v: number) => Math.trunc(v * factor + INCOME_ROUNDING);
  return {
    gold: f(inc.gold),
    material: f(inc.material),
    men: f(inc.men),
    food: f(inc.food),
  };
};

/** Gold, building material and weeks of work. */
export interface Price {
  gold: number;
  material: number;
  weeks: number;
}
const price = (gold: number, material: number, weeks: number): Price => ({
  gold,
  material,
  weeks,
});
/**
 * Construction prices, which the council constructor FUN_00431fc2 writes into the tables gold 0x750f70, material
 * 0x6f0d20 and weeks 0x74f988, indexed kind * 0x2a + style. The 42 bridge pieces come in three price tiers; a tower
 * costs the same in each of its 3 styles; fortification styles 3..5 repeat 0..2.
 */
const BRIDGE_TIERS = [price(5, 2, 1), price(10, 5, 2), price(20, 8, 3)];
const TOWER = price(50, 10, 4);
const FORTIFICATION = [
  price(250, 50, 8),
  price(500, 100, 10),
  price(750, 150, 12),
];
const STRONGHOLD = [
  price(1000, 250, 15),
  price(1500, 330, 20),
  price(2100, 480, 25),
  price(1300, 270, 17),
  price(1700, 255, 22),
  price(2500, 500, 27),
];
/**
 * Price tier of a bridge piece (the fill loops in FUN_00431fc2). Bridge style button t builds a piece of tier t
 * (FUN_0042f249 searches pieces 0..6 and 20..25 for button 0, and so on).
 */
export function bridgeTier(piece: number): 0 | 1 | 2 {
  if (piece < 7 || (piece >= 20 && piece < 26)) return 0;
  if (
    piece < 11 ||
    (piece >= 17 && piece < 20) ||
    (piece >= 26 && piece < 30) ||
    (piece >= 38 && piece < 41)
  )
    return 1;
  return 2;
}
/** Price of building one architecture new. */
export function buildPrice(kind: BuildKind, style: number): Price {
  switch (kind) {
    case 0:
      return BRIDGE_TIERS[bridgeTier(style)];
    case 1:
      return TOWER;
    case 2:
      return FORTIFICATION[style % 3];
    case 3:
      return STRONGHOLD[style];
  }
}

/** Repair costs this multiple of the damaged share of the building's price (the double at 0x469198, FUN_0042f249). */
export const REPAIR_FACTOR = 1.1;
/** An upgrade costs this multiple of the price difference between the two architectures (0x4691a0, FUN_0042f249). */
export const UPGRADE_FACTOR = 1.25;
/**
 * Strength of a building, which a repair weighs its damage against (the ints at 0x48e990, indexed kind * 6 + style).
 * Bridges and towers have none (0). For fortification styles 0..2 it is 255 hit points for each of their 56, 77 and 97
 * wall, tower and gate tiles; styles 3..5 of both castles repeat 0..2.
 */
const STRENGTH: Partial<Record<BuildKind, readonly number[]>> = {
  2: [14280, 19635, 24735, 14280, 19635, 24735],
  3: [41310, 60945, 112455, 41310, 60945, 112455],
};
export const strength = (kind: BuildKind, style: number): number =>
  STRENGTH[kind]?.[style] ?? 0;
/**
 * Share of a building that its damage stands for (FUN_0042f249): the damage over the strength, or 1 for a building
 * whose strength is under 1. The damage adds up every hit, so the share can be over 1.
 */
export const damageShare = (kind: BuildKind, style: number, damage: number) => {
  const total = strength(kind, style);
  return total < 1 ? 1 : damage / total;
};

/**
 * A building's damage counter. A save from before it was kept has only damaged or ruined, which count as half and all
 * of the strength, and at least 1 so that the building still needs a repair.
 */
export const damageCount = (
  kind: BuildKind,
  style: number,
  d: BuildingDamage
): number =>
  d.legacy
    ? Math.max(1, Math.trunc((d.legacy / 2) * strength(kind, style)))
    : d.total;

/**
 * A saved game from before the damage was counted, which kept damaged (1) or ruined (2) for each building: those
 * become `legacy` damage, which `damageCount` and the battle read.
 */
export function withCountedDamage(s: GameState): GameState {
  const old = (d: BuildingDamage | 1 | 2) => typeof d === 'number';
  if (!s.counties?.some((c) => Object.values(c.damage ?? {}).some(old)))
    return s;
  return {
    ...s,
    counties: s.counties.map((c) =>
      c.damage
        ? {
            ...c,
            damage: Object.fromEntries(
              Object.entries(c.damage).map(
                ([i, d]: [string, BuildingDamage | 1 | 2]) => [
                  i,
                  typeof d === 'number'
                    ? { total: 0, tiles: [], legacy: d }
                    : d,
                ]
              )
            ),
          }
        : c
    ),
  };
}

/**
 * Repair (FUN_0042f249 mode 0, stored per county in 0x752078 gold, 0x7520a8 material, 0x752048 weeks): each of the
 * building's price figures times the damaged share times 1.1, truncated, and at least 1. `damage` is the building's
 * damage counter (its record's +0x27c8).
 */
export function repairCost(
  kind: BuildKind,
  style: number,
  damage: number
): Price {
  const p = buildPrice(kind, style);
  const share = damageShare(kind, style, damage);
  const f = (v: number) => Math.max(1, Math.trunc(share * v * REPAIR_FACTOR));
  return price(f(p.gold), f(p.material), f(p.weeks));
}

/**
 * Upgrade (FUN_0042f249 mode 1, 0x42f850..0x42f95c, stored per county in 0x752138 gold, 0x752168 material, 0x752108
 * weeks): each price difference between the new and the old architecture (0x750f70, 0x6f0d20, 0x74f988) times 1.25,
 * truncated toward zero by `__ftol`. Only the gold has to go up, so the material can come out below zero: stronghold
 * 1 to 4 costs -93 and 3 to 4 costs -18, which the order pays out (FUN_00433843 subtracts it) and a cancel takes back.
 * The work is done once the county's counter, 1 at the start and 1 more at each end of the week, is over the weeks
 * (FUN_0043ebfb), after which FUN_00413940 rebuilds the castle in place.
 */
export function upgradeCost(
  from: { kind: BuildKind; style: number },
  to: { kind: BuildKind; style: number }
): Price {
  const a = buildPrice(from.kind, from.style),
    b = buildPrice(to.kind, to.style);
  const f = (v: number) => Math.trunc(v * UPGRADE_FACTOR);
  return price(
    f(b.gold - a.gold),
    f(b.material - a.material),
    f(b.weeks - a.weeks)
  );
}

export interface Construction {
  kind: BuildKind;
  style: number;
  x: number;
  y: number;
  weeks: number;
  total: number;
  mode: 'build' | 'upgrade' | 'repair';
  target?: number;
  /** What was paid, refunded on a cancel (saves from before this was kept have none). */
  paid?: { gold: number; material: number };
}
/** What the player asks for; the weeks and the price follow from it. */
export type ConstructionOrder = Omit<Construction, 'weeks' | 'total' | 'paid'>;

/**
 * The county's buildings: the EXE's placements (FUN_00414790), as they are after our upgrades, followed by the ones we
 * built.
 */
export const countyBuildings = (
  gd: GameData,
  s: GameState,
  county: number
): Building[] => {
  const { upgraded, built } = s.counties[county];
  return [
    ...gd.buildings
      .filter((b) => b.county === county)
      .map((b, i) => upgraded?.[i] ?? b),
    ...(built ?? []),
  ];
};

export const stylesOf = (gd: GameData, kind: BuildKind) =>
  gd.styles.filter((t) => t.kind === kind);

/**
 * What the architecture level allows to be built (FUN_0043579b, help FUN_004393fe case 2, both a fall-through switch
 * on DAT_0046b7dc): level 1 bridges, 2 also towers, 3 also fortifications, 4 also strongholds.
 */
export const buildableKinds = (architecture: number) =>
  BUILD_ORDER.filter((k) => k < architecture);
/**
 * Whether the style buttons offer this architecture. Bridges have 1 button (the cheapest tier) at architecture 1 and
 * 3 from architecture 2, one per price tier; we offer every piece of an open tier. A tower has 1 button, for which
 * FUN_0042f249 uses any of the 3 tower styles; fortifications have 3 buttons (styles 0..2: styles 3..5 only stand
 * where the EXE placed them) and strongholds 6.
 */
export function selectableStyle(
  kind: BuildKind,
  style: number,
  architecture: number
) {
  switch (kind) {
    case 0:
      return bridgeTier(style) < (architecture < 2 ? 1 : 3);
    case 1:
      return true;
    case 2:
      return style < 3;
    case 3:
      return true;
  }
}
/** The architectures a kind can be built in at this architecture level (none while the kind is still locked). */
export const buildableStyles = (
  gd: GameData,
  kind: BuildKind,
  architecture: number
) =>
  buildableKinds(architecture).includes(kind)
    ? stylesOf(gd, kind).filter((t) =>
        selectableStyle(kind, t.style, architecture)
      )
    : [];

/**
 * The numbered architecture buttons of a kind (FUN_004375fe): the styles each one stands for. A bridge button stands
 * for every piece of its price tier, the tower button for all three towers: the site decides which piece it becomes.
 */
export function architectures(
  gd: GameData,
  kind: BuildKind,
  architecture: number
): number[][] {
  const styles = buildableStyles(gd, kind, architecture).map((t) => t.style);
  if (kind === 0)
    return [0, 1, 2]
      .map((tier) => styles.filter((s) => bridgeTier(s) === tier))
      .filter((pieces) => pieces.length);
  return kind === 1 ? (styles.length ? [styles] : []) : styles.map((s) => [s]);
}

/** A place where a building of this style can stand, in county tiles. */
export interface Site {
  style: number;
  x: number;
  y: number;
}

/** The EXE's number for the site a building stands on, or -1 for one that stands elsewhere (older saves). */
export const siteOf = (gd: GameData, b: Building) =>
  gd.sites[b.county][b.kind][b.style].findIndex(
    ([x, y]) => x === b.x && y === b.y
  );

/**
 * The sites still free for any of `styles` (FUN_004251a9 and FUN_0042f249, mode 2). A bridge site is taken by a bridge
 * at the same tile. For the other kinds a site number is taken by any building of that kind with that number, where
 * fortifications and strongholds share their numbers. A building from an older save that stands on no site takes the
 * sites it overlaps.
 */
export function freeSites(
  gd: GameData,
  s: GameState,
  county: number,
  kind: BuildKind,
  styles: number[]
): Site[] {
  const list = countyBuildings(gd, s, county);
  const group = (k: number) => (k === 3 ? 2 : k);
  const same = list.filter((b) => group(b.kind) === group(kind));
  const numbers = new Set(same.map((b) => siteOf(gd, b)));
  const stray = list.filter((b) => siteOf(gd, b) < 0);
  return styles.flatMap((style) => {
    const [x0, y0, x1, y1] = gd.styles.find(
      (t) => t.kind === kind && t.style === style
    )!.src;
    return gd.sites[county][kind][style].flatMap(([x, y], i) => {
      const taken =
        kind === 0 ? same.some((b) => b.x === x && b.y === y) : numbers.has(i);
      const overlaps = stray.some(
        (b) =>
          x < b.x + b.src[2] - b.src[0] &&
          b.x < x + x1 - x0 &&
          y < b.y + b.src[3] - b.src[1] &&
          b.y < y + y1 - y0
      );
      return taken || overlaps ? [] : [{ style, x, y }];
    });
  });
}

/**
 * Whether one architecture can be upgraded to another, the site aside (FUN_0042f249 mode 1): only castles (kind above
 * 1), only to a dearer one (gold 0x750f70), and either a later style of the same kind or a fortification to a
 * stronghold.
 */
export function canUpgrade(
  from: { kind: BuildKind; style: number },
  to: { kind: BuildKind; style: number }
): boolean {
  if (from.kind < 2) return false;
  if (
    buildPrice(to.kind, to.style).gold <= buildPrice(from.kind, from.style).gold
  )
    return false;
  return to.kind === from.kind
    ? from.style < to.style
    : from.kind === 2 && to.kind === 3;
}

/**
 * Where building `b` would stand after an upgrade to this architecture, or undefined when that is not possible
 * (FUN_0042f249 mode 1): `canUpgrade`, and only where the site has room for the new one (its site number is below
 * the new architecture's site count, 0x470900). Its walls then start at that architecture's own tile for the site. A
 * castle from an older save that stands on no site is rebuilt where it is.
 */
export function upgradeSite(
  gd: GameData,
  b: Building,
  kind: BuildKind,
  style: number
): Site | undefined {
  if (
    !canUpgrade({ kind: b.kind as BuildKind, style: b.style }, { kind, style })
  )
    return undefined;
  const site = siteOf(gd, b);
  if (site < 0) return kind === b.kind ? { style, x: b.x, y: b.y } : undefined;
  const at = gd.sites[b.county][kind][style][site];
  return at && { style, x: at[0], y: at[1] };
}

/**
 * The council voice when an order is short (FUN_00433843): 0x11 short of materials, 0x12 short of gold, 0x13 short
 * of both; nothing when it can be paid.
 */
export function shortVoice(
  res: { gold: number; material: number },
  price: { gold: number; material: number }
): number | undefined {
  const gold = res.gold < price.gold;
  const material = res.material < price.material;
  if (gold && material) return 0x13;
  if (gold) return 0x12;
  if (material) return 0x11;
  return undefined;
}

/** Price of a construction order, or undefined when it is not possible (nothing to repair, nothing to upgrade to). */
export function constructionCost(
  gd: GameData,
  s: GameState,
  county: number,
  c: ConstructionOrder
): Price | undefined {
  if (c.mode === 'build')
    return buildableStyles(gd, c.kind, s.architecture).some(
      (t) => t.style === c.style
    )
      ? buildPrice(c.kind, c.style)
      : undefined;
  const b =
    c.target === undefined
      ? undefined
      : countyBuildings(gd, s, county)[c.target];
  if (!b) return undefined;
  const kind = b.kind as BuildKind;
  if (c.mode === 'repair') {
    const damage = s.counties[county].damage?.[c.target!];
    return damage
      ? repairCost(kind, b.style, damageCount(kind, b.style, damage))
      : undefined;
  }
  const allowed = buildableStyles(gd, c.kind, s.architecture).some(
    (t) => t.style === c.style
  );
  return allowed && upgradeSite(gd, b, c.kind, c.style)
    ? upgradeCost({ kind, style: b.style }, { kind: c.kind, style: c.style })
    : undefined;
}

/** Start building, upgrading or repairing; pays at once. Returns the state unchanged when it cannot. */
export function startConstruction(
  gd: GameData,
  s: GameState,
  county: number,
  c: ConstructionOrder
): GameState {
  const cs = s.counties[county];
  if (cs.owner !== 'player' || cs.construction) return s;
  const cost = constructionCost(gd, s, county, c);
  if (!cost || s.res.gold < cost.gold || s.res.material < cost.material)
    return s;
  const counties = [...s.counties];
  counties[county] = {
    ...cs,
    construction: {
      ...c,
      weeks: 0,
      total: cost.weeks,
      paid: { gold: cost.gold, material: cost.material },
    },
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

/**
 * A construction can be called off with a full refund only before its first week is over: FUN_0043579b refunds while
 * the county's counter is still 1, and the help text says "Click to cancel" only then.
 */
export const canCancelConstruction = (c: Construction | undefined) =>
  !!c && c.weeks === 0;
export function cancelConstruction(s: GameState, county: number): GameState {
  const cs = s.counties[county];
  const c = cs.construction;
  // the tab only acts on our own counties: a job in a county we lost cannot be called off
  if (!canCancelConstruction(c) || cs.owner !== 'player') return s;
  const paid =
    c!.paid ??
    (c!.mode === 'build'
      ? buildPrice(c!.kind, c!.style)
      : { gold: 0, material: 0 });
  const counties = [...s.counties];
  counties[county] = { ...cs, construction: undefined };
  return {
    ...s,
    counties,
    res: {
      ...s.res,
      gold: s.res.gold + paid.gold,
      material: s.res.material + paid.material,
    },
  };
}
