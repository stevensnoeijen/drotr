import { describe, expect, it } from 'vitest';

import type { GameState } from './state';
import { cancelOrder } from './state';
import {
  conditionPool,
  healConditions,
  putFirst,
  takeFirst,
  tidyConditions,
} from './unit-condition';

describe('tidyConditions', () => {
  it('keeps one record per unit and drops the fresh ones at the end', () => {
    expect(
      tidyConditions(
        { 0: [{ hp: 0.5 }, {}, { blows: 3 }, { hp: 1, blows: 0 }, {}] },
        { 0: 5 }
      )
    ).toEqual({ 0: [{ hp: 0.5 }, {}, { blows: 3 }] });
  });

  it('cuts a kind down to the units there are, from the end', () => {
    expect(
      tidyConditions(
        { 0: [{ hp: 0.5 }, { blows: 3 }], 3: [{ hp: 0.2 }] },
        {
          0: 1,
        }
      )
    ).toEqual({ 0: [{ hp: 0.5 }] });
  });

  it('is nothing when every unit is fresh, and keeps no records for spies', () => {
    expect(tidyConditions({ 0: [{ hp: 1 }, { blows: 0 }] }, { 0: 2 })).toBe(
      undefined
    );
    expect(tidyConditions({ 8: [{ hp: 0.5 }] }, { 8: 1 })).toBe(undefined);
    expect(tidyConditions(undefined, { 0: 3 })).toBe(undefined);
  });
});

describe('takeFirst and putFirst', () => {
  const c = { 0: [{ hp: 0.5 }, {}, { blows: 20 }], 1: [{ hp: 0.3 }] };

  it('takes the first units of each kind sent', () => {
    expect(takeFirst(c, { 0: 2 })).toEqual({
      taken: { 0: [{ hp: 0.5 }, {}] },
      left: { 0: [{ blows: 20 }], 1: [{ hp: 0.3 }] },
    });
  });

  it('takes the records there are when more units go than have one', () => {
    expect(takeFirst(c, { 1: 4 })).toEqual({
      taken: { 1: [{ hp: 0.3 }] },
      left: { 0: c[0] },
    });
    expect(takeFirst(undefined, { 0: 2 })).toEqual({});
  });

  it('puts the units of a cancelled order back in front, padded to their number', () => {
    const { left, taken } = takeFirst(c, { 0: 1, 1: 3 });
    expect(
      tidyConditions(putFirst(left, taken, { 0: 1, 1: 3 }), { 0: 3, 1: 3 })
    ).toEqual(c);
    // two swordsmen went, the first fresh and the second hurt: the fresh one keeps its place
    expect(
      putFirst({ 0: [{ blows: 9 }] }, { 0: [{}, { hp: 0.4 }] }, { 0: 3 })
    ).toEqual({
      0: [{}, { hp: 0.4 }, {}, { blows: 9 }],
    });
    expect(
      putFirst({ 0: [{ blows: 9 }] }, { 0: [{ hp: 0.4 }] }, { 0: 3 })
    ).toEqual({
      0: [{ hp: 0.4 }, {}, {}, { blows: 9 }],
    });
    expect(putFirst(c, undefined, { 0: 2 })).toBe(c);
  });

  it('an order cancelled gives the county back its units with their records', () => {
    const s = {
      counties: [
        {
          owner: 'player',
          army: { 0: 1 },
          training: {},
          conditions: { 0: [{ blows: 9 }] },
        },
      ],
      orders: [
        { from: 0, to: 1, army: { 0: 2 }, conditions: { 0: [{ hp: 0.4 }] } },
      ],
    } as unknown as GameState;
    const r = cancelOrder(s, 0);
    expect(r.orders).toEqual([]);
    expect(r.counties[0].army).toEqual({ 0: 3 });
    expect(r.counties[0].conditions).toEqual({
      0: [{ hp: 0.4 }, {}, { blows: 9 }],
    });
  });
});

describe('healConditions', () => {
  it('gives every hurt unit a tenth of its full hit points, up to the full (FUN_0043ebfb)', () => {
    const h = healConditions({
      0: [{ hp: 0.25, blows: 4 }, { hp: 0.95 }, {}],
    })!;
    expect(h[0]![0].hp).toBeCloseTo(0.35);
    expect(h[0]![0].blows).toBe(4);
    expect(h[0]![1].hp).toBe(1);
    expect(h[0]![2]).toEqual({});
    expect(healConditions(undefined)).toBe(undefined);
  });
});

describe('conditionPool', () => {
  it('hands out each side’s records to the units of their kind in order, then fresh ones', () => {
    const pool = conditionPool([
      { 0: [{ hp: 0.5 }, { blows: 20 }] },
      undefined,
    ]);
    expect(pool.take(0, 0)).toEqual({ hp: 0.5 });
    expect(pool.take(1, 0)).toEqual({});
    expect(pool.take(0, 1)).toEqual({});
    expect(pool.take(0, 0)).toEqual({ blows: 20 });
    expect(pool.take(0, 0)).toEqual({});
    expect(conditionPool().take(0, 0)).toEqual({});
  });
});
