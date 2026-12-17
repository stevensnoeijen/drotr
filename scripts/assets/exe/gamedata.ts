/**
 * Builds `gamedata.json` from DRACULA.EXE: static `.data` tables are read
 * straight from the file, literal initialisers and constant call arguments
 * from the machine code of the functions that set them up. Every table cites
 * its source address or function; see docs/EXE_FORMATS.md, section
 * "Game data", for how each was found and how sure it is.
 */
import type {
  Building,
  CountyData,
  GameData,
  Pair,
  UnitTable,
} from '../../../src/game/data/gamedata';
import { FUNCTIONS, type DraculaExe } from './dracula-exe';
import { readCString, readI32, readU8 } from './pe';
import { stringsIn } from './strings';

/** County ids 0..11 = Braila..Tirgo, alphabetical (filename switch in FUN_0044a1e0). */
export const COUNTY_NAMES = [
  'Braila',
  'Brasov',
  'Cuerta',
  'Fagaras',
  'Giurgiu',
  'Hirsova',
  'Ostrov',
  'Pitesti',
  'Rasova',
  'Sibiu',
  'Snagov',
  'Tirgo',
] as const;
const COUNTIES = COUNTY_NAMES.length;

/** Calendar start: year DAT_0048ea98 starts at 0x5b0 (FUN_0043ebfb, FUN_004219f0 caller). */
const START_YEAR = 0x5b0;

/** Weekly income per county, i32 x 12 each; FUN_0043ebfb adds them to the owner's treasury. */
const INCOME_TABLES = {
  gold: 0x46ffc8,
  material: 0x46fff8,
  men: 0x470028,
  food: 0x470058,
} as const;

/**
 * Unit tables `[type * 8 + level * 4]`, 9 types x 2 upgrade levels. Build time
 * and costs are read by training (FUN_00433192) and its completion
 * (FUN_0043ebfb); the combat columns by the battle functions 0x455c10,
 * 0x45a520, 0x45ae40 (reach: `2 * statA` cells; reload: `8 * range` frames, the
 * table named `range` after its Training column) and 0x4580e0, their names
 * matched to the Training columns (strings 0x491910..).
 */
const UNIT_TABLES: Record<UnitTable, number> = {
  buildTime: 0x492368,
  attack: 0x4923b0,
  accuracy: 0x4923f8,
  defence: 0x492440,
  hp: 0x492488,
  speed: 0x4924d0,
  statA: 0x492518,
  statB: 0x492560,
  range: 0x4925a8,
  costGold: 0x4925f0,
  costMen: 0x492638,
  costMaterial: 0x492680,
  upkeep: 0x4926c8,
  // Line counts of the Training table's bar columns (FUN_0043904c): each cell shows that many lines.
  barAttack: 0x4926c8,
  barAccuracy: 0x492710,
  barDefence: 0x492758,
  barHp: 0x4927a0,
  barSpeed: 0x4927e8,
  barRange: 0x492830,
};
const UNIT_TYPES = 9;

/** Garrison points the Sultan tops each border county up to, i32 x 12 (FUN_0043e597). */
const SULTAN_GARRISON_TARGET = 0x48eb60;

/** Army entry cell per (county, neighbour), index county * 12 + neighbour: row table, then column table (FUN_00424e61). */
const ENTRY_ROWS = 0x74fc28;
const ENTRY_COLS = 0x74fe68;

/** Council movement arrows per (from, to), index from * 12 + to: y, x and direction tables (FUN_004316e4). */
const ARROW_Y = 0x7500e0;
const ARROW_X = 0x750320;
const ARROW_DIR = 0x751468;

/** FUN_00421c60(1, 0, dx, dy, 0, y0, w, y1) draws one county's piece of the province map (FUN_00415550). */
const DRAW_MAP_PIECE = 0x421c60;

/**
 * Garrison camp spots (FUN_00414db0): records of 0x150 bytes per county at
 * 0x5e7740; four group counts at +0..+0xc, x at +0x10 + g * 0x28 + i * 4 and
 * y at +0xb0 + g * 0x28 + i * 4, on the 256-cell grid.
 */
const CAMP_RECORDS = 0x5e7740;
const CAMP_RECORD_BYTES = 0x150;

/** FUN_00448997(county, kind, style, pos, 1) places one building (FUN_00414790 -> FUN_0040f1b0). */
const PLACE_BUILDING = 0x448997;
/** Destination tile per placement, bytes indexed pos + (style + (kind + county * 4) * 0x2a) * 0x1e. */
const PLACEMENT_X = 0x4710e0;
const PLACEMENT_Y = 0x47fd20;
/** Number of placements per architecture, bytes indexed style + (kind + county * 4) * 0x2a. */
const PLACEMENT_COUNT = 0x470900;
/** Template rect in BUILDING.MAP tiles per architecture, bytes indexed kind * 0x2a + style. */
const TEMPLATE_X0 = 0x46b1a0;
const TEMPLATE_Y0 = 0x46b248;
const TEMPLATE_X1 = 0x46b2f0;
const TEMPLATE_Y1 = 0x46b398;
const STYLES_PER_KIND = 0x2a;
const BUILDING_KINDS = 4;
/** Architectures per kind: bridge pieces, towers, fortifications, strongholds. */
const STYLE_COUNT = [42, 3, 6, 6];

/** In-game help (0x46d800..) and the fragments of the weekly event texts (0x48ee00..0x491200). */
const HELP_TEXT = [0x46d800, 0x46f000] as const;
const EVENT_TEXT = [0x48ee00, 0x491200] as const;

/** Credits (FUN_0041b14a): 0xc2 line pointers at 0x46b978, a null pointer is a blank line; Windows-1252. */
const CREDIT_LINES = 0x46b978;
const CREDIT_LINE_COUNT = 0xc2;

/** Thrown when the EXE does not hold what an extractor expects. */
export class GameDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameDataError';
  }
}

/** Constant arguments of every call to `target` in `fn` that has at least `count` known ones. */
function callArgs(
  exe: DraculaExe,
  fn: readonly [number, number],
  target: number,
  count: number
): number[][] {
  return exe
    .constants(fn)
    .calls.filter((c) => c.target === target)
    .map((c) => c.args.slice(0, count))
    .filter(
      (a): a is number[] =>
        a.length === count && a.every((v) => v !== undefined)
    );
}

function entryCells(
  exe: DraculaExe
): Map<number, [number | null, number | null]> {
  const entries = new Map<number, [number | null, number | null]>();
  const span = COUNTIES * COUNTIES;
  for (const [address, value] of exe.literals(FUNCTIONS.entryCells)) {
    const col = address >= ENTRY_COLS;
    const k = (address - (col ? ENTRY_COLS : ENTRY_ROWS)) / 4;
    if (!Number.isInteger(k) || k < 0 || k >= span) continue;
    const e = entries.get(k) ?? [null, null];
    e[col ? 1 : 0] = value;
    entries.set(k, e);
  }
  return entries;
}

function moveArrows(exe: DraculaExe): GameData['arrows'] {
  const lit = exe.literals(FUNCTIONS.moveArrows);
  const arrows: GameData['arrows'] = [];
  for (let k = 0; k < COUNTIES * COUNTIES; k++) {
    const y = lit.get(ARROW_Y + k * 4);
    const x = lit.get(ARROW_X + k * 4);
    if (x === undefined || y === undefined) continue;
    arrows.push({
      from: Math.floor(k / COUNTIES),
      to: k % COUNTIES,
      x,
      y,
      dir: lit.get(ARROW_DIR + k * 4) ?? null,
    });
  }
  return arrows;
}

function mapPieces(exe: DraculaExe): CountyData['piece'][] {
  const pieces = callArgs(exe, FUNCTIONS.councilSetup, DRAW_MAP_PIECE, 8)
    .filter((a) => a[0] === 1 && a[1] === 0 && a[4] === 0)
    .map(([, , dx, dy, , y0, w, y1]) => ({ dx, dy, y: y0, w, h: y1 - y0 }));
  if (pieces.length !== COUNTIES) {
    throw new GameDataError(
      `expected ${COUNTIES} province map pieces in FUN_00415550, found ${pieces.length}`
    );
  }
  return pieces;
}

function campSpots(
  exe: DraculaExe,
  county: number
): { spots: Pair[]; classes: [number, number, number, number] } {
  const lit = exe.literals(FUNCTIONS.campSpots);
  const r = CAMP_RECORDS + county * CAMP_RECORD_BYTES;
  const spots: Pair[] = [];
  const classes: [number, number, number, number] = [0, 0, 0, 0];
  for (let g = 0; g < 4; g++) {
    const n = lit.get(r + 4 * g) ?? 0;
    classes[g] = n;
    for (let i = 0; i < n; i++) {
      const x = lit.get(r + 0x10 + g * 0x28 + i * 4);
      const y = lit.get(r + 0xb0 + g * 0x28 + i * 4);
      if (x === undefined || y === undefined) {
        throw new GameDataError(
          `camp spot ${g}/${i} of county ${county} is not set`
        );
      }
      spots.push([x, y]);
    }
  }
  return { spots, classes };
}

const templateRect = (
  exe: DraculaExe,
  j: number
): [number, number, number, number] => [
  readU8(exe.image, TEMPLATE_X0 + j),
  readU8(exe.image, TEMPLATE_Y0 + j),
  readU8(exe.image, TEMPLATE_X1 + j),
  readU8(exe.image, TEMPLATE_Y1 + j),
];

function buildings(exe: DraculaExe): Building[] {
  return callArgs(exe, FUNCTIONS.buildingPlacements, PLACE_BUILDING, 5).map(
    ([county, kind, style, pos]) => {
      const i = pos + (style + (kind + county * 4) * STYLES_PER_KIND) * 0x1e;
      return {
        county,
        kind,
        style,
        x: readU8(exe.image, PLACEMENT_X + i),
        y: readU8(exe.image, PLACEMENT_Y + i),
        src: templateRect(exe, kind * STYLES_PER_KIND + style),
      };
    }
  );
}

/** Every place a building can stand, as [x, y] tiles per county, kind and style; the index is the EXE's site number. */
function sites(exe: DraculaExe): GameData['sites'] {
  return Array.from({ length: COUNTIES }, (_, county) =>
    Array.from({ length: BUILDING_KINDS }, (_, kind) =>
      Array.from({ length: STYLES_PER_KIND }, (_, style) => {
        const j = style + (kind + county * 4) * STYLES_PER_KIND;
        return Array.from(
          { length: readU8(exe.image, PLACEMENT_COUNT + j) },
          (_, pos): Pair => [
            readU8(exe.image, PLACEMENT_X + j * 0x1e + pos),
            readU8(exe.image, PLACEMENT_Y + j * 0x1e + pos),
          ]
        );
      }).slice(0, STYLE_COUNT[kind])
    )
  );
}

/** Every architecture the EXE can place: 42 bridge pieces, 3 towers, 6 fortifications, 6 strongholds. */
function styles(exe: DraculaExe): GameData['styles'] {
  const out: GameData['styles'] = [];
  for (let kind = 0; kind < BUILDING_KINDS; kind++) {
    for (let style = 0; style < STYLES_PER_KIND; style++) {
      const src = templateRect(exe, kind * STYLES_PER_KIND + style);
      if (src[2] > src[0]) out.push({ kind, style, src });
    }
  }
  return out;
}

function credits(exe: DraculaExe): string[] {
  const lines: string[] = [];
  for (let i = 0; i < CREDIT_LINE_COUNT; i++) {
    const va = readI32(exe.image, CREDIT_LINES + 4 * i) >>> 0;
    let line = '';
    if (va) {
      try {
        line = readCString(exe.image, va);
      } catch {
        line = ''; // a pointer outside the file's data: shown as a blank line
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Extracts the game data from the English DRACULA.EXE. */
export function extractGameData(exe: DraculaExe): GameData {
  const { image } = exe;
  const entries = entryCells(exe);
  const arrows = moveArrows(exe);
  const pieces = mapPieces(exe);

  // County adjacency: the symmetric closure of the entry and arrow tables. The EXE itself uses the arrow flags
  // only (FUN_00425186); the entry table adds Braila-Giurgiu, a known gap in DIFFERENCES.md.
  const adjacent = Array.from({ length: COUNTIES }, () => new Set<number>());
  const link = (a: number, b: number) => {
    adjacent[a].add(b);
    adjacent[b].add(a);
  };
  for (const k of entries.keys()) link(Math.floor(k / COUNTIES), k % COUNTIES);
  for (const a of arrows) link(a.from, a.to);

  const counties: CountyData[] = COUNTY_NAMES.map((name, i) => {
    const countyEntries: CountyData['entries'] = {};
    for (let j = 0; j < COUNTIES; j++) {
      const e = entries.get(i * COUNTIES + j);
      if (e) countyEntries[String(j)] = e;
    }
    const income = (va: number) => readI32(image, va + i * 4);
    return {
      id: i,
      name,
      map: name.toLowerCase(),
      income: {
        gold: income(INCOME_TABLES.gold),
        material: income(INCOME_TABLES.material),
        men: income(INCOME_TABLES.men),
        food: income(INCOME_TABLES.food),
      },
      neighbours: [...adjacent[i]].sort((a, b) => a - b),
      entries: countyEntries,
      ...(({ spots, classes }) => ({ camps: spots, campClasses: classes }))(
        campSpots(exe, i)
      ),
      piece: pieces[i],
    };
  });

  const units = Object.fromEntries(
    Object.entries(UNIT_TABLES).map(([name, base]) => [
      name,
      Array.from({ length: UNIT_TYPES }, (_, t): Pair => [
        readI32(image, base + t * 8),
        readI32(image, base + t * 8 + 4),
      ]),
    ])
  ) as Record<UnitTable, Pair[]>;

  const text = (range: readonly [number, number]) =>
    stringsIn(image, range[0], range[1]).map((s) => s.text);

  return {
    startYear: START_YEAR,
    buildings: buildings(exe),
    styles: styles(exe),
    sites: sites(exe),
    counties,
    arrows,
    units,
    sultan: {
      garrisonTarget: Array.from({ length: COUNTIES }, (_, i) =>
        readI32(image, SULTAN_GARRISON_TARGET + i * 4)
      ),
    },
    text: {
      help: text(HELP_TEXT),
      events: text(EVENT_TEXT),
      credits: credits(exe),
    },
  };
}
