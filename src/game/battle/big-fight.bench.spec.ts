import { describe, it } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import type { UnitEntity } from '~/engine/units/entity';
import {
  type UnitEvent,
  animationSystem,
  combatSystem,
  movementSystem,
  targetingSystem,
} from '~/engine/units/systems';
import { strikeSystem } from '~/engine/units/strike';
import { testUnit } from '~/test/unit-fixtures';

import { createEffects, shotSprites } from './battle-effects';
import { CELL_PX } from '../formats/map';
import { createPathBudget } from './path-budget';
import { draculaUnitRules, FRAME_SECONDS, STRIKE_RULES } from './unit-rules';

/**
 * Headless profile of a 180 against 180 fight on open ground: the engine's
 * systems run frame after frame and each one is timed. Skipped unless
 * `BENCH=1`; run it with `BENCH=1 npx vitest run big-fight.bench`.
 */
describe.skipIf(!process.env.BENCH)('big fight profile', () => {
  it('times the systems of 180 against 180', () => {
    const rules = draculaUnitRules();
    const world = createWorld<UnitEntity>();
    const passable = () => true;
    const spawn = (side: 0 | 1, i: number) => {
      const col = i % 18;
      const row = Math.floor(i / 18);
      const x = (side === 0 ? 80 + col : 140 - col) * CELL_PX + CELL_PX / 2;
      const y = (100 + row * 2) * CELL_PX + CELL_PX / 2;
      const shooter = i % 3 === 1;
      const unit = testUnit(
        side,
        x,
        y,
        shooter ? { range: 12, sight: 14 } : { sight: 12 },
        {}
      );
      unit.unit!.type = shooter ? 1 : 0;
      world.add(unit);
    };
    for (let i = 0; i < 180; i++) {
      spawn(0, i);
      spawn(1, i);
    }
    const budget = createPathBudget();
    const events: UnitEvent[] = [];
    const effects = createEffects();
    const spikes: string[] = [];
    const times: Record<string, number> = {};
    const time = (name: string, f: () => void) => {
      const t = performance.now();
      f();
      times[name] = (times[name] ?? 0) + performance.now() - t;
    };
    const dt = FRAME_SECONDS;
    const frames = 400;
    const frameMs: number[] = [];
    for (let f = 0; f < frames; f++) {
      const start = performance.now();
      const spent0 = budget.left;
      time('targeting', () => targetingSystem(world, rules, dt));
      budget.refill(dt);
      time('strike', () =>
        strikeSystem(
          world,
          dt,
          rules,
          STRIKE_RULES,
          passable,
          undefined,
          budget,
          Math.random,
          events
        )
      );
      time('movement', () =>
        movementSystem(world, dt, rules, passable, undefined, budget)
      );
      time('combat', () => combatSystem(world, dt, rules, Math.random, events));
      time('animation', () =>
        animationSystem(
          world,
          dt,
          rules,
          () => 8,
          () => {}
        )
      );
      // What the battle's draw step builds from shots and effects each frame.
      time('effects', () => {
        effects.step(dt, events);
        for (const _ of shotSprites(
          [...world.with('projectile')].map((p) => p.projectile),
          effects.list
        )) {
          // drained only, to cost the generator
        }
        events.length = 0;
      });
      const ms = performance.now() - start;
      if (ms > 25) {
        spikes.push(
          `frame ${f}: ${ms.toFixed(0)} ms, ${(spent0 - budget.left).toFixed(0)} path steps`
        );
      }
      frameMs.push(ms);
    }
    frameMs.sort((a, b) => a - b);
    const alive = [...world.with('unit', 'health')].filter(
      (e) => e.health.hp > 0
    ).length;
    const per = Object.fromEntries(
      Object.entries(times).map(([k, v]) => [k, +(v / frames).toFixed(3)])
    );
    console.log(spikes.join('\n'));
    console.log(
      JSON.stringify({
        alive,
        perFrameMs: per,
        frameMedian: +frameMs[frames >> 1].toFixed(2),
        frameP95: +frameMs[Math.floor(frames * 0.95)].toFixed(2),
        frameMax: +frameMs[frames - 1].toFixed(2),
      })
    );
  });
});
