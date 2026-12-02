import { FAGARAS, FIRST_ENTRY_FROM, newGame } from '../campaign/state';
import type { Army, GameState, Resources } from '../campaign/state';
import type { GameData } from '../data/gamedata';

/** How one side of a battle scenario starts. */
export interface ScenarioSide {
  /** Every unit the side fights with (the tower crossbowmen are part of it). */
  army: Army;
  /** Inside the castle courtyard, or outside its walls (in front of the gate). */
  at: 'castle' | 'outside';
  /** Crossbowmen holding the towers nearest the castle, `crossbowmen` in each of `count` towers. */
  towers?: { count: number; crossbowmen: number };
  /** The stance every unit of the side starts in; the enemy siege AI then marches idle attackers on our gate. */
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
}

export type TestScenario = BattleScenario | CouncilScenario;

/** Fagaras: the first map, with its castle. */
const COUNTY = FAGARAS;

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
    type: 'council',
    id: 'test-council',
    name: 'Council',
    description: 'Build and train in the council of Fagaras.',
    county: COUNTY,
    army: ALL_UNITS(2),
    res: { gold: 5000, material: 500, men: 500, food: 500 },
    armament: 3,
  },
];

export const findScenario = (id: string) =>
  TEST_SCENARIOS.find((s) => s.id === id);

/**
 * Test scenarios show in dev builds and in PR previews, never on the
 * production site. Previews are built with `VITE_TEST_SCENARIOS=true`; the
 * production build leaves it unset.
 */
export const testScenariosEnabled = (
  env: { DEV?: boolean; VITE_TEST_SCENARIOS?: string } = import.meta.env
): boolean => !!env.DEV || env.VITE_TEST_SCENARIOS === 'true';

/** The campaign a council scenario starts in: the scenario's county is ours and nothing is pending. */
export function councilGame(gd: GameData, s: CouncilScenario): GameState {
  const game = newGame(gd);
  game.counties[s.county] = {
    owner: 'player',
    army: { ...s.army },
    training: {},
  };
  return {
    ...game,
    res: { ...s.res },
    armament: s.armament,
    battles: [],
    log: [`Test scenario: ${s.name}.`],
  };
}
