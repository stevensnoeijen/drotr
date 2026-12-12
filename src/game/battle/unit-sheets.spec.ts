import { describe, expect, it } from 'vitest';

import { frameSource } from '~/engine/render/sprite-animator';
import { Anim } from '~/engine/units/entity';
import { cdUnitSprites, hasCdGameData } from '~/test/game-data';

import type { UnitSpriteType } from '../data/gamedata';
import { unitSheets } from './unit-sheets';

/** Height of BATTLE.ART. */
const ATLAS = 9367;

/** The juggernaut (type 5) as FUN_00454a00 lays it out: walk, ram and death per side. */
const JUGGERNAUT: UnitSpriteType = {
  type: 5,
  size: 64,
  offset: 12,
  states: [
    {
      frames: 6,
      base: [
        [0, 7488],
        [0, 8256],
        [576, 4672],
      ],
    },
    {
      frames: 8,
      base: [
        [0, 8128],
        [0, 8192],
        [0, 8128],
      ],
    },
    {
      frames: 4,
      base: [
        [0, 8855],
        [256, 8855],
        [0, 8855],
      ],
    },
  ],
};
const SWORDSMEN: UnitSpriteType = {
  type: 0,
  size: 32,
  offset: 6,
  states: [
    { frames: 8, base: [[0, 4160]] },
    { frames: 12, base: [[256, 4160]] },
    { frames: 4, base: [[0, 4416]] },
  ],
};

describe('unitSheets', () => {
  const sheets = unitSheets([SWORDSMEN, JUGGERNAUT]);
  const ram = sheets.get(5)!;

  it('draws the juggernaut’s ram from its one row, whichever way it faces', () => {
    for (const facing of [0, 2, 5, 7]) {
      expect(frameSource(ram, Anim.Attack, 0, 4, facing, ATLAS)).toEqual({
        rect: { x: 256, y: 8128, w: 64, h: 64 },
        tinted: false,
      });
      expect(
        frameSource(ram, Anim.Attack, 1, 7, facing, ATLAS).rect
      ).toMatchObject({ x: 448, y: 8192 });
    }
  });

  it('never shows a juggernaut the other side’s ram, at any frame or facing', () => {
    // Read per facing, the row under the blue ram (y 8128) is the red one
    // (y 8192), and the rows under that are other art.
    for (let facing = 0; facing < 8; facing++) {
      for (let frame = 0; frame < 8; frame++) {
        for (const side of [0, 1] as const) {
          const { rect, tinted } = frameSource(
            ram,
            Anim.Attack,
            side,
            frame,
            facing,
            ATLAS
          );
          expect(rect.y).toBe(JUGGERNAUT.states[1].base[side][1]);
          expect(tinted).toBe(false);
        }
      }
    }
  });

  it('keeps a row per facing for its walk and every other unit’s attack', () => {
    expect(frameSource(ram, Anim.Walk, 0, 1, 3, ATLAS).rect).toMatchObject({
      x: 64,
      y: 7488 + 3 * 64,
    });
    expect(
      frameSource(sheets.get(0)!, Anim.Attack, 0, 2, 3, ATLAS).rect
    ).toMatchObject({ x: 256 + 64, y: 4160 + 3 * 32 });
  });

  it('leaves out the types a battle does not draw', () => {
    const shot: UnitSpriteType = {
      ...SWORDSMEN,
      type: 9,
      states: [{ frames: 0, base: [] }, ...SWORDSMEN.states.slice(1)],
    };
    expect([...unitSheets([SWORDSMEN, shot]).keys()]).toEqual([0]);
  });

  it.runIf(hasCdGameData())(
    'reads the juggernaut as the EXE lays it out',
    () => {
      const real = cdUnitSprites()!.find((t) => t.type === 5);
      expect(real).toEqual(JUGGERNAUT);
    }
  );
});
