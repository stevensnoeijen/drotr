/**
 * The original's cheat codes, typed while the battle is paused (English
 * build, `docs/EXE_BATTLE_ENGINE.md`). The table is built by FUN_00414240;
 * letters reach the buffer through FUN_004145a0 only while the game is
 * paused (state 3, the window procedure at 0x41d4e4).
 */
import type { World } from 'miniplex';

import type { FogGrid } from '~/engine/grid/fog';
import { Fog } from '~/engine/grid/fog';
import { Anim, alive, type UnitStats } from '~/engine/units/entity';
import type { UnitRules } from '~/engine/units/rules';
import { hit, type UnitEvent } from '~/engine/units/systems';

import type { Track } from '../campaign/levels';
import type { Kind } from '../data/gamedata';
import type { BattleEntity } from './entity';
import { promote } from './veterans';

export type CheatId =
  | 'veterans'
  | 'artillery'
  | 'light'
  | 'armageddon'
  | 'undead'
  | 'kamikaze'
  | 'fog'
  | 'immortal'
  | 'speed'
  | 'persimonsson'
  | 'steel'
  | 'bricks';

/**
 * The codes in the order of the EXE's table (0x58f788 + 100 * i, handlers at
 * 0x58f758 + 4 * i). The order matters: the first exact match wins.
 */
export const CHEAT_CODES: readonly { id: CheatId; code: string }[] = [
  { id: 'veterans', code: 'SKILLCOMESBYAGE' }, // FUN_00413970
  { id: 'artillery', code: 'ARTILLERYCOMESINHANDY' }, // FUN_00413a30
  { id: 'light', code: 'LETTHEREBELIGHT' }, // FUN_00413b30
  { id: 'armageddon', code: 'ARMAGEDDON' }, // FUN_00413bf0
  { id: 'undead', code: 'NIGHTOFTHELIVINGDEAD' }, // FUN_00413cd0
  { id: 'kamikaze', code: 'KAMIKAZE' }, // FUN_00413dc0
  { id: 'fog', code: 'SHATTERTHEFOG' }, // FUN_00413ea0
  { id: 'immortal', code: 'IAMIMMORTAL' }, // FUN_00413f40
  { id: 'speed', code: 'TIMEISOFESSENCE' }, // FUN_00413fd0
  { id: 'persimonsson', code: 'PERSIMONSSON' }, // FUN_00414070
  { id: 'steel', code: 'STRONGERSTEEL' }, // 0x414200
  { id: 'bricks', code: 'BETTERBRICKS' }, // 0x414220
];

/** The buffer holds 100 bytes; FUN_004145a0 starts over once its length passes 0x62. */
const BUFFER_LIMIT = 0x62;

/**
 * How the typed letters compare with one code (FUN_00414490): -1 no match,
 * 0 a partial match, 1 an exact match. The comparison is quirky and ported
 * as it is: an empty side never matches; of equal length the strings must be
 * equal, and unequal ones still count as partial when the first letters are
 * the same; of different length the first letter is not compared at all,
 * only the letters from the second one on.
 */
export function matchCode(typed: string, code: string): -1 | 0 | 1 {
  if (!typed.length || !code.length) return -1;
  if (typed.length === code.length) {
    if (typed === code) return 1;
    return typed[0] === code[0] ? 0 : -1;
  }
  for (let i = 1; i < typed.length; i++) {
    if (typed[i] !== code[i]) return -1;
  }
  return 0;
}

/** The letters typed so far (the cheat object at 0x5ea5e0). */
export function createCheatBuffer() {
  let text = '';
  return {
    text: () => text,
    /**
     * One key press, `key` an upper-case letter or anything else (FUN_004145a0).
     * Anything but A-Z clears the buffer. A letter is appended and every code
     * compared (FUN_00414540): the first exact one wins and clears the buffer,
     * and when no code matches even partly, the whole buffer is cleared, the
     * letter that broke the match included: it does not start a new attempt.
     */
    type(key: string): CheatId | null {
      if (!/^[A-Z]$/.test(key)) {
        text = '';
        return null;
      }
      if (text.length > BUFFER_LIMIT) text = '';
      text += key;
      let partial = false;
      for (const { id, code } of CHEAT_CODES) {
        const m = matchCode(text, code);
        if (m === 1) {
          text = '';
          return id;
        }
        if (m === 0) partial = true;
      }
      if (!partial) text = '';
      return null;
    },
  };
}

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);
const isEditable = (t: EventTarget | null) =>
  t instanceof HTMLElement &&
  (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/**
 * Feeds key presses to `type` while `enabled` says so (the battle is paused).
 * Letters are upper-cased like the original's virtual key codes. Modifier
 * keys by themselves do not touch the buffer (design: the original sees them
 * as keys that reset it, but a browser sends one for every capital), and
 * nothing is taken from a text field, where the player is typing a name.
 */
export function bindCheatKeys(
  type: (key: string) => void,
  enabled: () => boolean,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window
): () => void {
  const onKey = (e: Event) => {
    const k = e as KeyboardEvent;
    if (!enabled() || MODIFIER_KEYS.has(k.key) || isEditable(k.target)) return;
    if (k.ctrlKey || k.metaKey || k.altKey) return;
    type(k.key.toUpperCase());
  };
  target.addEventListener('keydown', onKey);
  return () => target.removeEventListener('keydown', onKey);
}

/**
 * What the cheats changed in this battle. The EXE keeps these in globals
 * that nothing resets (the immortal flag 0x7a1470, the sight table 0x492560,
 * the movement table 0x4924d0), so they last as long as the process; the
 * remake keeps them per battle (design).
 */
export interface CheatState {
  immortal: boolean;
  /** Every unit type's sight is 7 (FUN_00413ea0). */
  sight: boolean;
  /** Every unit type moves at table speed 4 (FUN_00413fd0). */
  speed: boolean;
}

export const newCheatState = (): CheatState => ({
  immortal: false,
  sight: false,
  speed: false,
});

/** Sight of every unit type after SHATTERTHEFOG (FUN_00413ea0 writes 7 to 0x492560..). */
export const CHEAT_SIGHT = 7;
/** Movement table value of every unit type after TIMEISOFESSENCE (FUN_00413fd0 writes 4 to 0x4924d0..). */
export const CHEAT_SPEED = 4;
/** Damage of ARMAGEDDON and KAMIKAZE: 0x29a (FUN_0045b4d0(666, -1)). */
export const CHEAT_DAMAGE = 666;
/** Hit points of a revived unit (FUN_00413cd0 stores 1.0). */
export const REVIVED_HP = 1;
/** Experience SKILLCOMESBYAGE gives (FUN_00413970 stores 0x14); the veteran bonus starts above 15. */
export const CHEAT_EXPERIENCE = 20;
/** Unit types ARTILLERYCOMESINHANDY turns into artillery: knights, juggernauts, catapults (FUN_00413a30). */
export const ARTILLERY_FROM: readonly Kind[] = [3, 5, 6];
/** The artillery type it turns them into: the cannon. */
export const ARTILLERY: Kind = 7;
/** Sample volume the handlers set: -500 hundredths of a decibel (FUN_00424210(0xfffffe0c)). */
export const SAMPLE_VOLUME = 10 ** (-5 / 20);

/**
 * The sample a code plays (audio/extras/NN.wg, loaded by the handler before
 * its effect). KAMIKAZE plays 06b while immortal; STRONGERSTEEL and
 * BETTERBRICKS have none.
 */
export function cheatSample(id: CheatId, state: CheatState): string | null {
  switch (id) {
    case 'veterans':
      return 'extras/01';
    case 'artillery':
      return 'extras/02';
    case 'light':
      return 'extras/03';
    case 'armageddon':
      return 'extras/04';
    case 'undead':
      return 'extras/05';
    case 'kamikaze':
      return state.immortal ? 'extras/06b' : 'extras/06';
    case 'fog':
      return 'extras/07';
    case 'immortal':
      return 'extras/08';
    case 'speed':
      return 'extras/09';
    case 'persimonsson':
      return 'extras/10';
    default:
      return null;
  }
}

/**
 * The battle's rules with the cheats in force: immortality (the player's
 * units, side 0, take no damage: the EXE's damage function FUN_0045b4d0
 * returns at once for a unit of team 0 while 0x7a1470 is set, before anything
 * else, so it does not even react) and the movement table. The EXE multiplies
 * a unit's step by its table entry (0x4590cc), so a table value of 4 scales
 * the walking speed by 4 / the original entry; `moveStep` is that original
 * entry.
 */
export function withCheats(
  base: UnitRules,
  state: CheatState,
  moveStep: (e: BattleEntity) => number
): UnitRules {
  return {
    ...base,
    invulnerable: (e) =>
      (state.immortal && e.unit!.side === 0) || !!base.invulnerable?.(e),
    walkSpeed: (e) => {
      const speed = base.walkSpeed(e);
      const step = state.speed ? moveStep(e as BattleEntity) : 0;
      return step > 0 ? (speed * CHEAT_SPEED) / step : speed;
    },
  };
}

/** A unit's stats with the table cheats applied (SHATTERTHEFOG changes the sight table). */
export const cheatStats = (state: CheatState, stats: UnitStats): UnitStats =>
  state.sight ? { ...stats, sight: CHEAT_SIGHT } : stats;

export interface CheatContext {
  state: CheatState;
  world: World<BattleEntity>;
  rules: UnitRules;
  fog: FogGrid;
  /** The battle's events: deaths go here, so a destroyed gun shows its impact. */
  events: UnitEvent[];
  /** Stats of a kind as this battle gives them, cheats included. */
  stats(kind: Kind, veteran: boolean): UnitStats;
  /** The cannon's hit points at its current upgrade column (hp table at 0x4924c0 + 4 * 0x7a1464). */
  artilleryHp: number;
  /** Raises the campaign's armament or architecture level by one. */
  raise(track: Track): void;
  /** Shows the PERSIMONSSON text. */
  showText(): void;
}

const ofSide = (world: World<BattleEntity>, side: 0 | 1) =>
  [...world.with('unit', 'health', 'stats')].filter(
    (e) => e.unit.side === side
  );

/** Hits every living unit of `side` for 666: FUN_0045b4d0 skips the dead and the immortal. */
function strike(c: CheatContext, side: 0 | 1): void {
  // A damage amount like the original's, through armour there: nothing has
  // more than 300 hit points, so 666 kills whatever the armour takes off.
  for (const e of ofSide(c.world, side)) {
    if (alive(e)) hit(e, CHEAT_DAMAGE, c.rules, undefined, c.events);
  }
}

/** Runs one code's effect, after its sample has played. */
export function applyCheat(id: CheatId, c: CheatContext): void {
  switch (id) {
    case 'veterans':
      // FUN_00413970: experience 20 for every player unit, dead ones too.
      for (const e of ofSide(c.world, 0)) {
        if (e.kind !== undefined && !e.veteran) {
          promote(e, c.stats(e.kind, true));
        }
      }
      break;
    case 'artillery':
      // FUN_00413a30: player units of type 3, 5 and 6, dead ones too, become
      // type 7 with the cannon's hit points.
      for (const e of ofSide(c.world, 0)) {
        if (e.kind === undefined || !ARTILLERY_FROM.includes(e.kind)) continue;
        e.kind = ARTILLERY;
        e.unit.type = ARTILLERY;
        e.strike = undefined;
        e.stats = c.stats(ARTILLERY, !!e.veteran);
        e.health.max = e.stats.hp;
        e.health.hp = c.artilleryHp;
      }
      break;
    case 'light':
      // FUN_00413b30 clears the side's whole fog grid.
      c.fog.cells.fill(Fog.Seen);
      c.fog.version++;
      break;
    case 'armageddon':
      strike(c, 1);
      break;
    case 'undead':
      // FUN_00413cd0: dead player units get 1 hit point and are idle again.
      for (const e of ofSide(c.world, 0)) {
        if (e.dying === undefined) continue;
        e.dying = undefined;
        e.health.hp = REVIVED_HP;
        e.unit.anim = Anim.Walk;
        e.unit.animTime = 0;
        e.unit.frame = 0;
        e.unit.moving = false;
      }
      break;
    case 'kamikaze':
      // FUN_00413dc0: nothing happens while immortal.
      if (!c.state.immortal) strike(c, 0);
      break;
    case 'fog':
      c.state.sight = true;
      for (const e of c.world.with('unit', 'stats')) {
        e.stats = { ...e.stats, sight: CHEAT_SIGHT };
      }
      break;
    case 'immortal':
      c.state.immortal = true;
      break;
    case 'speed':
      c.state.speed = true;
      break;
    case 'persimonsson':
      c.showText();
      break;
    case 'steel':
      c.raise('armament');
      break;
    case 'bricks':
      c.raise('architecture');
      break;
  }
}
