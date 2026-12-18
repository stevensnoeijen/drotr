import { BATTLE_KINDS, type Kind } from '../data/gamedata';
import type { Army, GameState } from './state';

/**
 * What a unit keeps between battles besides its place: its wounds and its blow counter. The EXE keeps every unit of
 * a county as a battle unit record (`0x5e87c8`, `0x190` bytes), with its health at `+0x178` and its blows and shots at
 * `+8`, and the end of a battle (FUN_00448cbd) only drops the dead. So a unit that stays in its county goes into its
 * next battle as hurt and as experienced as it left the last one.
 */
export interface UnitCondition {
  /** Health as a share of its full hit points, above 0 and below 1; missing: unhurt. */
  hp?: number;
  /** Blows and shots that hit a unit so far (`+8`); a veteran has more than 15. Missing: none. */
  blows?: number;
}

/**
 * The condition of a county's units, per kind in the order the EXE keeps them: the first record is the first unit of
 * its kind, which is the first to leave, desert or fall to an event. Units past the end of their kind's list are
 * fresh (trained or arrived since), and so is an empty record. Only battle units have records.
 */
export type Conditions = Partial<Record<Kind, UnitCondition[]>>;

/** Health a unit wins back each week: a tenth of its full hit points, up to the full (FUN_0043ebfb). */
export const WEEKLY_HEAL = 0.1;

const clean = (u: UnitCondition): UnitCondition => ({
  ...(u.hp !== undefined && u.hp < 1 && { hp: u.hp }),
  ...(u.blows ? { blows: u.blows } : {}),
});
const fresh = (u: UnitCondition) => {
  const c = clean(u);
  return c.hp === undefined && c.blows === undefined;
};

/**
 * The records of `army`'s units: at most one per unit (extra ones off the end of their kind), without the fresh ones
 * at the end, and nothing at all when every unit is fresh.
 */
export function tidyConditions(
  c: Conditions | undefined,
  army: Army
): Conditions | undefined {
  if (!c) return undefined;
  const out: Conditions = {};
  for (const k of BATTLE_KINDS) {
    const list = (c[k] ?? []).slice(0, army[k] ?? 0).map(clean);
    while (list.length && fresh(list[list.length - 1])) list.pop();
    if (list.length) out[k] = list;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Takes the first units of each kind in `sent` out (FUN_00446db0 when they march off, FUN_0044546c when they desert
 * or fall to an event: both remove the first records of the kind). Returns the records of the units taken, for an
 * order that can still be cancelled, and those of the units that stay.
 */
export function takeFirst(
  c: Conditions | undefined,
  sent: Army
): { left?: Conditions; taken?: Conditions } {
  if (!c) return {};
  const left: Conditions = {};
  const taken: Conditions = {};
  for (const k of BATTLE_KINDS) {
    const list = c[k];
    if (!list?.length) continue;
    const n = sent[k] ?? 0;
    if (n > 0) taken[k] = list.slice(0, n);
    if (list.length > n) left[k] = list.slice(n);
  }
  const some = (x: Conditions) => (Object.keys(x).length ? x : undefined);
  return { left: some(left), taken: some(taken) };
}

/**
 * Puts the units of a cancelled order back in front of those that stayed: `back` holds the records `takeFirst` took
 * for the `count` units of each kind, so each kind's list is padded with fresh records up to that count first.
 */
export function putFirst(
  c: Conditions | undefined,
  back: Conditions | undefined,
  count: Army
): Conditions | undefined {
  if (!back) return c;
  const out: Conditions = { ...c };
  for (const k of BATTLE_KINDS) {
    const b = back[k];
    if (!b?.length) continue;
    const pad = Array.from(
      { length: Math.max(0, (count[k] ?? 0) - b.length) },
      () => ({})
    );
    out[k] = [...b, ...pad, ...(c?.[k] ?? [])];
  }
  return out;
}

/** A week of rest: every hurt unit wins back a tenth of its full hit points (FUN_0043ebfb). */
export function healConditions(
  c: Conditions | undefined
): Conditions | undefined {
  if (!c) return undefined;
  return Object.fromEntries(
    Object.entries(c).map(([k, list]) => [
      k,
      list.map((u) =>
        u.hp === undefined ? u : { ...u, hp: Math.min(1, u.hp + WEEKLY_HEAL) }
      ),
    ])
  );
}

/**
 * Hands out a battle's records one by one: the next unit of a kind that deploys on a side gets the next record of
 * that kind, and a fresh one once they run out.
 */
export function conditionPool(sides: readonly (Conditions | undefined)[] = []) {
  const next = new Map<string, number>();
  return {
    take(side: number, kind: Kind): UnitCondition {
      const key = `${side}:${kind}`;
      const i = next.get(key) ?? 0;
      next.set(key, i + 1);
      return sides[side]?.[kind]?.[i] ?? {};
    },
  };
}

/** The blow counter a veteran is given when only the number of veterans was kept: just past the threshold of 15. */
export const LEGACY_VETERAN_BLOWS = 16;

/**
 * Records for an army kept the old way, as a number of veterans per kind and one health for the county: the first
 * veterans of each kind are veterans, and every unit has that health.
 */
export function legacyConditions(
  army: Army,
  veterans: Army | undefined,
  health: number | undefined
): Conditions | undefined {
  const c: Conditions = {};
  for (const k of BATTLE_KINDS) {
    const n = army[k] ?? 0;
    const v = veterans?.[k] ?? 0;
    c[k] = Array.from({ length: n }, (_, i) => ({
      ...(health !== undefined && { hp: health }),
      ...(i < v && { blows: LEGACY_VETERAN_BLOWS }),
    }));
  }
  return tidyConditions(c, army);
}

interface LegacyFields {
  veterans?: Army;
  health?: number;
}
const withoutLegacy = <T extends object>(x: T): T =>
  Object.fromEntries(
    Object.entries(x).filter(([k]) => k !== 'veterans' && k !== 'health')
  ) as T;

/**
 * A saved game from before each unit kept its own condition, which kept veterans per kind and a mean health per county
 * (and veterans on the orders and the battles waiting): those become records (`legacyConditions`). The attackers of
 * a battle waiting start fresh, as every army that marches does.
 */
export function withUnitConditions(s: GameState): GameState {
  const old = (x: object) => 'veterans' in x || 'health' in x;
  if (!s.counties?.some(old) && !s.orders?.some(old) && !s.battles?.some(old))
    return s;
  return {
    ...s,
    counties: s.counties?.map((c) => {
      if (!old(c)) return c;
      const { veterans, health } = c as typeof c & LegacyFields;
      const conditions =
        c.conditions ?? legacyConditions(c.army, veterans, health);
      return { ...withoutLegacy(c), ...(conditions && { conditions }) };
    }),
    orders: s.orders?.map((o) => {
      if (!old(o)) return o;
      const { veterans } = o as typeof o & LegacyFields;
      const conditions = legacyConditions(o.army, veterans, undefined);
      return { ...withoutLegacy(o), ...(conditions && { conditions }) };
    }),
    battles: s.battles?.map((b) => (old(b) ? withoutLegacy(b) : b)),
  };
}
