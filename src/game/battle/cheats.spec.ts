import { describe, expect, it, vi } from 'vitest';

import { createWorld } from '~/engine/ecs/world';
import { FogGrid, Fog } from '~/engine/grid/fog';
import { Anim, type UnitStats } from '~/engine/units/entity';
import { combatSystem, hit } from '~/engine/units/systems';
import { testUnit, testUnitRules } from '~/test/unit-fixtures';

import type { Track } from '../campaign/levels';
import {
  applyCheat,
  bindCheatKeys,
  CHEAT_CODES,
  CHEAT_EXPERIENCE,
  CHEAT_SIGHT,
  CHEAT_SPEED,
  cheatSample,
  cheatStats,
  createCheatBuffer,
  matchCode,
  newCheatState,
  withCheats,
  type CheatContext,
  type CheatId,
} from './cheats';
import type { BattleEntity } from './entity';
import { walkSpeed } from './unit-rules';
import { isVeteran } from './veterans';

const type = (word: string) => {
  const b = createCheatBuffer();
  let hitId: CheatId | null = null;
  for (const k of word) hitId = b.type(k) ?? hitId;
  return { b, id: hitId };
};

describe('cheat input buffer', () => {
  it('has the 12 codes in the EXE table order', () => {
    expect(CHEAT_CODES.map((c) => c.code)).toEqual([
      'SKILLCOMESBYAGE',
      'ARTILLERYCOMESINHANDY',
      'LETTHEREBELIGHT',
      'ARMAGEDDON',
      'NIGHTOFTHELIVINGDEAD',
      'KAMIKAZE',
      'SHATTERTHEFOG',
      'IAMIMMORTAL',
      'TIMEISOFESSENCE',
      'PERSIMONSSON',
      'STRONGERSTEEL',
      'BETTERBRICKS',
    ]);
  });

  it('recognises every code and clears the buffer after it', () => {
    for (const { id, code } of CHEAT_CODES) {
      const { b, id: got } = type(code);
      expect(got).toBe(id);
      expect(b.text()).toBe('');
    }
  });

  it('keeps a partial match and clears everything when nothing matches', () => {
    const { b } = type('KAMI');
    expect(b.text()).toBe('KAMI');
    expect(b.type('X')).toBeNull();
    expect(b.text()).toBe('');
  });

  it('does not retry the letter that broke a match as a new start', () => {
    // FUN_00414540 clears the whole buffer, so the second K is lost.
    expect(type('KAMKAMIKAZE').id).toBeNull();
    expect(type('KKAMIKAZE').id).toBeNull();
    expect(type('KAMIKAZE').id).toBe('kamikaze');
  });

  it('is reset by any key that is not a letter A-Z', () => {
    const { b } = type('ARMAGED');
    expect(b.type('ENTER')).toBeNull();
    expect(b.text()).toBe('');
    expect(b.type('1')).toBeNull();
    for (const k of 'ARMAGEDDON') b.type(k);
    expect(b.text()).toBe('');
  });

  it('ports the comparison of FUN_00414490, quirks included', () => {
    expect(matchCode('', 'KAMIKAZE')).toBe(-1);
    expect(matchCode('KAMIKAZE', 'KAMIKAZE')).toBe(1);
    // different length: the first letter is not compared
    expect(matchCode('XAMI', 'KAMIKAZE')).toBe(0);
    expect(matchCode('X', 'KAMIKAZE')).toBe(0);
    expect(matchCode('KAMX', 'KAMIKAZE')).toBe(-1);
    expect(matchCode('KAMIKAZEE', 'KAMIKAZE')).toBe(-1);
    // same length, not equal: partial only with the same first letter
    expect(matchCode('KAMIKAZZ', 'KAMIKAZE')).toBe(0);
    expect(matchCode('XAMIKAZE', 'KAMIKAZE')).toBe(-1);
  });
});

describe('cheat keys', () => {
  const target = () => {
    const handlers: ((e: Event) => void)[] = [];
    return {
      handlers,
      addEventListener: (_: string, f: (e: Event) => void) => handlers.push(f),
      removeEventListener: vi.fn(),
    };
  };
  const press = (t: ReturnType<typeof target>, init: KeyboardEventInit) =>
    t.handlers.forEach((f) => f(new KeyboardEvent('keydown', init)));

  it('takes letters only while paused, upper-cased', () => {
    const t = target();
    const typed: string[] = [];
    let paused = false;
    bindCheatKeys(
      (k) => typed.push(k),
      () => paused,
      t as unknown as Window
    );
    press(t, { key: 'k' });
    paused = true;
    press(t, { key: 'k' });
    press(t, { key: 'A' });
    press(t, { key: 'Enter' });
    press(t, { key: 'Shift' });
    press(t, { key: 'x', ctrlKey: true });
    expect(typed).toEqual(['K', 'A', 'ENTER']);
  });

  it('ignores a text field', () => {
    const t = target();
    const typed: string[] = [];
    bindCheatKeys(
      (k) => typed.push(k),
      () => true,
      t as unknown as Window
    );
    const input = document.createElement('input');
    const e = new KeyboardEvent('keydown', { key: 'a' });
    Object.defineProperty(e, 'target', { value: input });
    t.handlers.forEach((f) => f(e));
    expect(typed).toEqual([]);
  });
});

const entity = (
  side: 0 | 1,
  kind: number,
  extra: Partial<BattleEntity> = {},
  stats: Partial<UnitStats> = {}
): BattleEntity => {
  const e = testUnit(side, 10 + kind * 40, 10 + side * 100, {
    hp: 25,
    ...stats,
  }) as BattleEntity;
  e.kind = kind as BattleEntity['kind'];
  e.unit!.type = kind;
  return Object.assign(e, extra);
};

function setup(entities: BattleEntity[]) {
  const world = createWorld<BattleEntity>();
  for (const e of entities) world.add(e);
  const state = newCheatState();
  const raised: Track[] = [];
  const text = vi.fn();
  const rules = withCheats(testUnitRules(), state);
  const fog = new FogGrid(8, Fog.Unexplored);
  const ctx: CheatContext = {
    state,
    world,
    rules,
    fog,
    events: [],
    stats: (kind) => ({
      ...entities[0].stats!,
      hp: kind === 7 ? 270 : 25,
      sight: state.sight ? CHEAT_SIGHT : 4,
    }),
    artilleryHp: 270,
    raise: (t) => raised.push(t),
    showText: text,
  };
  return { world, state, raised, text, rules, fog, ctx };
}

describe('cheat effects', () => {
  it('IAMIMMORTAL: the player takes no damage from any hit', () => {
    const player = entity(0, 0);
    const foe = entity(1, 0);
    const { ctx, rules, state } = setup([player, foe]);
    applyCheat('immortal', ctx);
    expect(state.immortal).toBe(true);
    hit(player, 999, rules, foe);
    expect(player.health!.hp).toBe(25);
    expect(player.target).toBeUndefined();
    // the same through the combat system, melee and projectiles alike
    foe.target = player;
    foe.position = { x: player.position!.x + 5, y: player.position!.y };
    combatSystem(createWorldOf(player, foe), 5, rules, () => 0);
    expect(player.health!.hp).toBe(25);
    hit(foe, 999, rules, player);
    expect(foe.dying).toBeDefined();
  });

  it('ARMAGEDDON: 666 damage kills every living enemy and no player unit', () => {
    const p = entity(0, 0);
    const foes = [entity(1, 0), entity(1, 6), entity(1, 7)];
    const dead = entity(1, 0, { dying: -1 });
    dead.health!.hp = 0;
    const { ctx } = setup([p, ...foes, dead]);
    applyCheat('armageddon', ctx);
    // the battle hears of the deaths, so a destroyed gun shows its impact
    expect(ctx.events.map((e) => [e.kind, e.type])).toEqual([
      ['death', 0],
      ['death', 6],
      ['death', 7],
    ]);
    expect(foes.every((e) => e.dying !== undefined && e.health!.hp < 0)).toBe(
      true
    );
    expect(p.dying).toBeUndefined();
    expect(dead.dying).toBe(-1);
    expect(dead.health!.hp).toBe(0);
  });

  it('KAMIKAZE: kills the whole player army unless immortal, which keeps it', () => {
    const mine = [entity(0, 0), entity(0, 3)];
    const foe = entity(1, 0);
    const a = setup([...mine, foe]);
    applyCheat('kamikaze', a.ctx);
    expect(mine.every((e) => e.dying !== undefined)).toBe(true);
    expect(foe.dying).toBeUndefined();

    const safe = [entity(0, 0)];
    const b = setup(safe);
    applyCheat('immortal', b.ctx);
    applyCheat('kamikaze', b.ctx);
    expect(safe[0].dying).toBeUndefined();
    expect(safe[0].health!.hp).toBe(25);
  });

  it('SHATTERTHEFOG: sight 7 for every unit, now and for units made later', () => {
    const a = entity(0, 0);
    const b = entity(1, 1);
    const { ctx, state } = setup([a, b]);
    applyCheat('fog', ctx);
    expect(a.stats!.sight).toBe(7);
    expect(b.stats!.sight).toBe(7);
    expect(cheatStats(state, a.stats!).sight).toBe(7);
    expect(cheatStats(newCheatState(), { ...a.stats!, sight: 3 }).sight).toBe(
      3
    );
  });

  it('LETTHEREBELIGHT: the whole map becomes known land, not seen', () => {
    const { ctx, fog } = setup([entity(0, 0)]);
    const v = fog.version;
    applyCheat('light', ctx);
    expect([...fog.cells].every((c) => c === Fog.Known)).toBe(true);
    expect(fog.version).toBeGreaterThan(v);
  });

  it('NIGHTOFTHELIVINGDEAD: dead player units live again with 1 hit point', () => {
    const body = entity(0, 3, { dying: -2, selected: false });
    body.health!.hp = -4;
    body.unit!.anim = Anim.Die;
    body.unit!.frame = 5;
    const enemyBody = entity(1, 0, { dying: -2 });
    enemyBody.health!.hp = 0;
    const living = entity(0, 0);
    const { ctx, rules } = setup([body, enemyBody, living]);
    applyCheat('undead', ctx);
    expect(body.dying).toBeUndefined();
    expect(body.health!.hp).toBe(1);
    expect(body.unit!.anim).toBe(Anim.Walk);
    expect(body.unit!.frame).toBe(0);
    expect(enemyBody.dying).toBe(-2);
    expect(living.health!.hp).toBe(25);
    // properly alive: a hit can kill it again
    hit(body, 1, rules);
    expect(body.dying).toBeDefined();
  });

  it('SKILLCOMESBYAGE: every player unit, dead ones too, gets a blow counter of 20', () => {
    const a = entity(0, 0);
    const dead = entity(0, 1);
    dead.dying = 0.3;
    const foe = entity(1, 0);
    const { ctx } = setup([a, dead, foe]);
    applyCheat('veterans', ctx);
    expect(a.blows).toBe(CHEAT_EXPERIENCE);
    expect(isVeteran(a)).toBe(true);
    expect(dead.blows).toBe(CHEAT_EXPERIENCE);
    expect(a.health!.max).toBe(25);
    expect(foe.blows).toBeUndefined();
  });

  it('ARTILLERYCOMESINHANDY: knights, juggernauts and catapults become cannons with its hit points', () => {
    const converted = [3, 5, 6].map((k) => entity(0, k));
    const kept = [entity(0, 0), entity(0, 1), entity(0, 7), entity(1, 3)];
    const corpse = entity(0, 3, { dying: -1 });
    const { ctx } = setup([...converted, ...kept, corpse]);
    applyCheat('artillery', ctx);
    for (const e of [...converted, corpse]) {
      expect(e.kind).toBe(7);
      expect(e.unit!.type).toBe(7);
      expect(e.health!.hp).toBe(270);
      expect(e.health!.max).toBe(270);
    }
    expect(corpse.dying).toBe(-1); // the dead stay dead, as in the EXE
    expect(kept.map((e) => e.kind)).toEqual([0, 1, 7, 3]);
  });

  it('TIMEISOFESSENCE: speed 4 for every unit, now and for units made later', () => {
    const swordsman = entity(0, 0, {}, { speed: 2 });
    const catapult = entity(1, 6, {}, { speed: 1 });
    const { ctx, state } = setup([swordsman, catapult]);
    expect(walkSpeed(swordsman)).toBe(40);
    applyCheat('speed', ctx);
    expect(state.speed).toBe(true);
    expect(swordsman.stats!.speed).toBe(CHEAT_SPEED);
    expect(catapult.stats!.speed).toBe(CHEAT_SPEED);
    // 4 pixels a frame at 20 frames a second
    expect(walkSpeed(swordsman)).toBe(80);
    expect(walkSpeed(catapult)).toBe(80);
    expect(cheatStats(state, { ...swordsman.stats!, speed: 1 }).speed).toBe(4);
    expect(
      cheatStats(newCheatState(), { ...swordsman.stats!, speed: 1 }).speed
    ).toBe(1);
  });

  it('STRONGERSTEEL and BETTERBRICKS raise their campaign level; PERSIMONSSON shows its text', () => {
    const { ctx, raised, text } = setup([entity(0, 0)]);
    applyCheat('steel', ctx);
    applyCheat('bricks', ctx);
    applyCheat('persimonsson', ctx);
    expect(raised).toEqual(['armament', 'architecture']);
    expect(text).toHaveBeenCalledOnce();
  });

  it('plays the sample of each code, 06b for KAMIKAZE while immortal, none for the levels', () => {
    const s = newCheatState();
    expect(
      (
        [
          'veterans',
          'artillery',
          'light',
          'armageddon',
          'undead',
          'kamikaze',
          'fog',
          'immortal',
          'speed',
          'persimonsson',
        ] as const
      ).map((id) => cheatSample(id, s))
    ).toEqual([
      'extras/01',
      'extras/02',
      'extras/03',
      'extras/04',
      'extras/05',
      'extras/06',
      'extras/07',
      'extras/08',
      'extras/09',
      'extras/10',
    ]);
    s.immortal = true;
    expect(cheatSample('kamikaze', s)).toBe('extras/06b');
    expect(cheatSample('steel', s)).toBeNull();
    expect(cheatSample('bricks', s)).toBeNull();
  });
});

function createWorldOf(...es: BattleEntity[]) {
  const w = createWorld<BattleEntity>();
  for (const e of es) w.add(e);
  return w;
}
