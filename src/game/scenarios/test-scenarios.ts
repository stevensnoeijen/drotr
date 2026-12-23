import { FAGARAS, FIRST_ENTRY_FROM, newGame } from '../campaign/state';
import type { Army, GameState, Resources } from '../campaign/state';
import { MAX_LEVEL } from '../campaign/levels';
import type { GameData } from '../data/gamedata';

/** How one side of a battle scenario starts. */
export interface ScenarioSide {
  /** Every unit the side fights with (the tower crossbowmen are part of it). */
  army: Army;
  /** Inside the castle courtyard, outside its walls (in front of the gate), or far from the castle, out of the way. */
  at: 'castle' | 'outside' | 'far';
  /** Crossbowmen holding the towers nearest the castle, `crossbowmen` in each of `count` towers. */
  towers?: { count: number; crossbowmen: number };
  /** The stance every unit of the side starts in; the enemy's siege AI turns its own units berserk as it starts. */
  mind?: 'coward' | 'normal' | 'berserk';
}

/** A test battle: starts at once in a set situation. */
export interface BattleScenario {
  type: 'battle';
  id: string;
  name: string;
  description: string;
  county: number;
  /** The neighbour the attackers arrive from. */
  from: number;
  playerAttacks: boolean;
  /** The castle gate at the start. */
  gate: 'shut' | 'open';
  player: ScenarioSide;
  enemy: ScenarioSide;
}

/** A test council: the council screen of a county we hold, without playing the campaign up to it. */
export interface CouncilScenario {
  type: 'council';
  id: string;
  name: string;
  description: string;
  county: number;
  army: Army;
  res: Resources;
  /** Armament level, which gates what can be trained. */
  armament: number;
  /** Architecture level, which gates what can be built. */
  architecture: number;
  /** Other counties we hold, with no army. */
  holds?: number[];
}

export type TestScenario = BattleScenario | CouncilScenario;

/** Fagaras: the first map, with its castle. */
const COUNTY = FAGARAS;
/** Counties whose building sites hold every castle style (Fagaras has none). */
const CUERTA = 2;
const OSTROV = 6;

/** Every unit type that fights: swordsmen, crossbowmen, knights, juggernaut, catapult and cannon. */
const ALL_UNITS = (n: number): Army => ({
  0: n * 3,
  1: n * 3,
  3: n,
  5: n,
  6: n,
  7: n,
});

export const TEST_SCENARIOS: readonly TestScenario[] = [
  {
    type: 'battle',
    id: 'test-siege-defence',
    name: 'Siege defence',
    description: 'Defend the castle of Fagaras against a mixed army.',
    county: COUNTY,
    from: FIRST_ENTRY_FROM,
    playerAttacks: false,
    gate: 'shut',
    player: {
      army: ALL_UNITS(3),
      at: 'castle',
      towers: { count: 2, crossbowmen: 3 },
    },
    enemy: { army: ALL_UNITS(5), at: 'outside', mind: 'berserk' },
  },
  {
    type: 'battle',
    id: 'test-siege-offence',
    name: 'Siege offence',
    description: 'Break into the garrisoned castle of Fagaras.',
    county: COUNTY,
    from: FIRST_ENTRY_FROM,
    playerAttacks: true,
    gate: 'shut',
    player: { army: ALL_UNITS(4), at: 'outside' },
    enemy: {
      army: ALL_UNITS(3),
      at: 'castle',
      towers: { count: 2, crossbowmen: 3 },
    },
  },
  {
    type: 'battle',
    id: 'test-big-fight',
    name: 'Big fight',
    description:
      'Defend the castle of Fagaras against a 180-strong army with 180 of our own, to see how the battle copes with many units.',
    county: COUNTY,
    from: FIRST_ENTRY_FROM,
    playerAttacks: false,
    gate: 'open',
    player: { army: ALL_UNITS(18), at: 'castle' },
    enemy: { army: ALL_UNITS(18), at: 'outside', mind: 'berserk' },
  },
  {
    type: 'battle',
    id: 'test-group-move',
    name: 'Group move',
    description:
      'Send a mixed army through the open gate of Fagaras into the empty courtyard, to see how a group moves together. One enemy waits far off, so the battle does not end at once.',
    county: COUNTY,
    from: FIRST_ENTRY_FROM,
    playerAttacks: true,
    gate: 'open',
    player: { army: { 0: 12, 1: 6, 3: 4, 6: 1 }, at: 'outside' },
    enemy: { army: { 0: 1 }, at: 'far' },
  },
  {
    type: 'council',
    id: 'test-council',
    name: 'Council',
    description:
      'Build and train in the council of Fagaras, with every kind of building researched. We also hold Cuerta and Ostrov, whose sites cover every castle style.',
    county: COUNTY,
    army: ALL_UNITS(2),
    res: { gold: 50000, material: 5000, men: 500, food: 500 },
    armament: 3,
    architecture: MAX_LEVEL.architecture,
    holds: [CUERTA, OSTROV],
  },
];

export const findScenario = (id: string) =>
  TEST_SCENARIOS.find((s) => s.id === id);

/** The campaign a council scenario starts in: the scenario's county is ours and nothing is pending. */
export function councilGame(gd: GameData, s: CouncilScenario): GameState {
  const game = newGame(gd);
  for (const c of s.holds ?? [])
    game.counties[c] = { owner: 'player', army: {}, training: {} };
  game.counties[s.county] = {
    owner: 'player',
    army: { ...s.army },
    training: {},
  };
  return {
    ...game,
    res: { ...s.res },
    armament: s.armament,
    architecture: s.architecture,
    battles: [],
    log: [`Test scenario: ${s.name}.`],
  };
}
