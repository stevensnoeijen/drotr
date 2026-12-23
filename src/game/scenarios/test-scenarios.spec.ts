import { beforeAll, describe, expect, it } from 'vitest';

import { openGround } from '~/engine/grid/open-ground';
import { readCdFile } from '~/test/cd-assets';
import { cdGameData, hasCdGameData } from '~/test/game-data';

import { FAGARAS } from '../campaign/state';
import { BATTLE_KINDS, type Building, type GameData } from '../data/gamedata';
import { architectures, freeSites } from '../campaign/construction';
import {
  applyBuildings,
  decodeMap,
  findGates,
  isBlocked,
  type CountyMap,
  type Gate,
} from '../formats/map';
import type { Field, Placement } from '../battle/garrison';
import { footprint } from '../battle/unit-rules';
import { deployScenario, scenarioSetup } from './scenario-deploy';
import { testScenariosEnabled } from './enabled';
import {
  councilGame,
  findScenario,
  TEST_SCENARIOS,
  type BattleScenario,
} from './test-scenarios';

const battles = TEST_SCENARIOS.filter(
  (s): s is BattleScenario => s.type === 'battle'
);

const bytes = (file: string) => {
  const b = readCdFile(file);
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer;
};

describe('test scenario definitions', () => {
  it('use the test- prefix, unique ids, and the first map', () => {
    const ids = TEST_SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of TEST_SCENARIOS) {
      expect(s.id.startsWith('test-')).toBe(true);
      expect(s.county).toBe(FAGARAS);
    }
    expect(ids).toEqual(
      expect.arrayContaining([
        'test-siege-defence',
        'test-siege-offence',
        'test-council',
      ])
    );
  });

  it('finds a scenario by id', () => {
    expect(findScenario('test-council')?.type).toBe('council');
    expect(findScenario('nope')).toBeUndefined();
  });

  it('puts every unit type on both sides of a battle scenario', () => {
    // The group move needs no siege engines of every kind, and a token enemy.
    for (const s of battles.filter((b) => b.id !== 'test-group-move')) {
      for (const side of [s.player, s.enemy]) {
        for (const k of BATTLE_KINDS) expect(side.army[k]).toBeGreaterThan(0);
      }
    }
  });

  it('defends in the castle and attacks from outside it', () => {
    const defence = findScenario('test-siege-defence') as BattleScenario;
    const offence = findScenario('test-siege-offence') as BattleScenario;
    expect(defence.playerAttacks).toBe(false);
    expect(defence.player.at).toBe('castle');
    expect(defence.enemy.at).toBe('outside');
    expect(defence.gate).toBe('shut');
    expect(offence.playerAttacks).toBe(true);
    expect(offence.player.at).toBe('outside');
    expect(offence.enemy.at).toBe('castle');
    expect(offence.enemy.towers?.crossbowmen).toBeGreaterThan(0);
  });

  it('sends a mixed army with knights through the open gate, a token enemy far off', () => {
    const s = findScenario('test-group-move') as BattleScenario;
    expect(s.gate).toBe('open');
    expect(s.player.at).toBe('outside');
    expect(s.player.army[3]).toBeGreaterThan(0);
    expect(s.player.army[0]).toBeGreaterThan(0);
    expect(s.enemy).toMatchObject({ at: 'far', army: { 0: 1 } });
  });

  it('builds a battle setup that deploys through the scenario', () => {
    const setup = scenarioSetup(battles[0], 50, 50);
    expect(setup.county).toBe(FAGARAS);
    expect(setup.playerAttacks).toBe(battles[0].playerAttacks);
    expect(setup.gatesOpen).toBe(false);
    expect(setup.deploy).toBeTypeOf('function');
  });
});

describe('testScenariosEnabled', () => {
  it('is on only with the explicit test flag, not in plain dev or production', () => {
    expect(testScenariosEnabled({ VITE_TEST_SCENARIOS: 'true' })).toBe(true);
    expect(testScenariosEnabled({ VITE_TEST_SCENARIOS: 'false' })).toBe(false);
    expect(testScenariosEnabled({})).toBe(false);
  });
});

describe.runIf(hasCdGameData())('with the game data', () => {
  let gd: GameData;
  beforeAll(() => {
    gd = cdGameData()!;
  });

  it('starts the council scenario in a county we hold, with nothing pending', () => {
    const s = findScenario('test-council')!;
    if (s.type !== 'council') throw new Error('not a council scenario');
    const game = councilGame(gd, s);
    expect(game.counties[s.county].owner).toBe('player');
    expect(game.battles).toEqual([]);
    expect(game.outcome).toBeUndefined();
    expect(game.armament).toBe(s.armament);
    expect(game.counties[s.county].army).toEqual(s.army);
    expect(game.architecture).toBe(s.architecture);
    for (const c of s.holds ?? [])
      expect(game.counties[c].owner).toBe('player');
  });

  it('offers every kind of building somewhere in the council scenario', () => {
    const s = findScenario('test-council')!;
    if (s.type !== 'council') throw new Error('not a council scenario');
    const game = councilGame(gd, s);
    const held = [s.county, ...(s.holds ?? [])];
    for (const kind of [0, 1, 2, 3] as const)
      for (const styles of architectures(gd, kind, game.architecture))
        expect(
          held.some((c) => freeSites(gd, game, c, kind, styles).length > 0)
        ).toBe(true);
  });

  describe.each(battles.map((s) => [s.id, s] as const))('%s', (_, s) => {
    let map: CountyMap;
    let buildings: Building[];
    let gates: Gate[];
    let placements: Placement[];
    let castle: { x0: number; y0: number; x1: number; y1: number };

    beforeAll(() => {
      const building = bytes('COUNTIES/BUILDING.MAP');
      buildings = gd.buildings.filter((b) => b.county === s.county);
      map = applyBuildings(
        decodeMap(
          bytes(`COUNTIES/${gd.counties[s.county].map.toUpperCase()}.MAP`)
        ),
        building,
        buildings
      );
      gates = findGates(building, buildings);
      const ground = openGround(
        (x, y) =>
          !isBlocked(map, x, y) ||
          gates.some((g) => g.cells.some((c) => c.x === x && c.y === y))
      );
      const field: Field = { map, ground, taken: new Set() };
      placements = deployScenario(field, buildings, gates, [s.player, s.enemy]);
      const keep = buildings.find((b) => b.kind === 2)!;
      castle = {
        x0: keep.x * 2,
        y0: keep.y * 2,
        x1: (keep.x + keep.src[2] - keep.src[0]) * 2,
        y1: (keep.y + keep.src[3] - keep.src[1]) * 2,
      };
    });

    const inCastle = (p: Placement) =>
      p.cell.x >= castle.x0 &&
      p.cell.x < castle.x1 &&
      p.cell.y >= castle.y0 &&
      p.cell.y < castle.y1;

    it('places every unit of both sides, every unit type among them', () => {
      for (const side of [0, 1] as const) {
        const army = side ? s.enemy.army : s.player.army;
        for (const k of BATTLE_KINDS) {
          expect(
            placements.filter((p) => p.side === side && p.kind === k).length
          ).toBe(army[k]);
        }
      }
    });

    it('puts every unit on walkable cells, none on another', () => {
      const taken = new Set<string>();
      for (const p of placements) {
        for (let dx = 0; dx < footprint(p.kind); dx++) {
          for (let dy = 0; dy < footprint(p.kind); dy++) {
            const key = `${p.cell.x + dx},${p.cell.y + dy}`;
            expect(isBlocked(map, p.cell.x + dx, p.cell.y + dy)).toBe(false);
            expect(taken.has(key)).toBe(false);
            taken.add(key);
          }
        }
      }
    });

    it('starts each side inside the castle or outside its walls', () => {
      for (const side of [0, 1] as const) {
        const spec = side ? s.enemy : s.player;
        const field = placements.filter((p) => p.side === side && !p.hold);
        const inside = field.filter(inCastle).length;
        if (spec.at !== 'castle') {
          expect(inside).toBe(0);
        } else if (s.id === 'test-big-fight') {
          // 180 units are more than the courtyard holds: the rest spill out
          // through the walls; the courtyard is filled first.
          expect(inside).toBeGreaterThan(0);
        } else {
          expect(inside).toBe(field.length);
        }
      }
    });

    it('mans the towers with crossbowmen that hold their post', () => {
      for (const side of [0, 1] as const) {
        const spec = side ? s.enemy : s.player;
        const held = placements.filter((p) => p.side === side && p.hold);
        const want =
          (spec.towers?.count ?? 0) * (spec.towers?.crossbowmen ?? 0);
        expect(held).toHaveLength(want);
        for (const p of held) expect(p.kind).toBe(1);
      }
    });

    it('gives the stance the side asks for', () => {
      for (const p of placements) {
        expect(p.mind).toBe((p.side ? s.enemy : s.player).mind);
      }
    });
  });
});
