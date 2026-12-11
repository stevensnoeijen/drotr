import type { Point } from '~/engine/grid/pathfinding';

import type { Building } from '../data/gamedata';
import type { Gate } from '../formats/map';
import { defendPoint } from '../battle/deploy';
import { placeArmy, type Field, type Placement } from '../battle/garrison';
import { gateCentre } from '../battle/gates';
import type { BattleSetup } from '../battle/battle';
import type { BattleScenario, ScenarioSide } from './test-scenarios';

/** How far in front of the gate an army outside the walls starts, in cells. */
const OUTSIDE_DISTANCE = 14;

/** The towers of the county (kind 0 and 1), nearest `from` first, with their index. */
function nearestTowers(buildings: Building[], from: Point) {
  const dist = (b: Building) => Math.hypot(b.x * 2 - from.x, b.y * 2 - from.y);
  return buildings
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b.kind === 0 || b.kind === 1)
    .sort((a, c) => dist(a.b) - dist(c.b));
}

/**
 * Where both sides of a battle scenario start (the sides are `[player, enemy]`).
 * The castle is the county's stronghold: "castle" is its courtyard,
 * "outside" the open ground in front of its first gate. Towers are manned
 * like the EXE's garrisons (crossbowmen holding their post, FUN_004175d0).
 */
export function deployScenario(
  field: Field,
  buildings: Building[],
  gates: Gate[],
  sides: [ScenarioSide, ScenarioSide]
): Placement[] {
  const keep = defendPoint(buildings, { x: 0, y: 0 });
  const inside = field.ground.near(keep);
  const gate = gates[0] && gateCentre(gates[0]);
  const outside = gate
    ? field.ground.near({
        x: Math.round(
          gate.x +
            ((gate.x - keep.x) / Math.hypot(gate.x - keep.x, gate.y - keep.y)) *
              OUTSIDE_DISTANCE
        ),
        y: Math.round(
          gate.y +
            ((gate.y - keep.y) / Math.hypot(gate.x - keep.x, gate.y - keep.y)) *
              OUTSIDE_DISTANCE
        ),
      })
    : inside;
  const towers = nearestTowers(buildings, keep);
  const out: Placement[] = [];
  sides.forEach((side, i) => {
    const s = i as 0 | 1;
    const rest = { ...side.army };
    const mine: Placement[] = [];
    for (const { b } of towers.slice(0, side.towers?.count ?? 0)) {
      const n = Math.min(side.towers!.crossbowmen, rest[1] ?? 0);
      rest[1] = (rest[1] ?? 0) - n;
      mine.push(
        ...placeArmy(
          field,
          { 1: n },
          s,
          { x: b.x * 2 + (b.kind === 1 ? 3 : 2), y: b.y * 2 + 3 },
          true
        )
      );
    }
    mine.push(
      ...placeArmy(field, rest, s, side.at === 'castle' ? inside : outside)
    );
    out.push(...mine.map((p) => ({ ...p, mind: side.mind })));
  });
  return out;
}

/**
 * The battle a scenario starts. The land is known from the start (the
 * shadow of war hides only enemy units), our side can retreat to end the
 * battle early, and the veterans and health are the defaults.
 */
export function scenarioSetup(
  s: BattleScenario,
  speed: number,
  scrollSpeed: number
): BattleSetup {
  return {
    county: s.county,
    from: s.from,
    player: s.player.army,
    enemy: s.enemy.army,
    playerAttacks: s.playerAttacks,
    speed,
    scrollSpeed,
    canLeave: true,
    escHint: 'Esc: council',
    ownCounty: true,
    knownMap: true,
    gatesOpen: s.gate === 'open',
    deploy: (field, buildings, gates) =>
      deployScenario(field, buildings, gates, [s.player, s.enemy]),
  };
}
