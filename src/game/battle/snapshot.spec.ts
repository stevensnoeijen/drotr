import { describe, expect, it } from 'vitest';

import type { BattleSnapshot } from '../campaign/state';
import { resumable } from './snapshot';

const unit = (side: 0 | 1) =>
  ({
    kind: 'swordsman',
    side,
    x: 0,
    y: 0,
    hp: 1,
    dir: 0,
  }) as unknown as BattleSnapshot['units'][number];

describe('resumable', () => {
  it('goes on with a battle that has units on both sides', () => {
    expect(resumable({ units: [unit(0), unit(1)] })).toBe(true);
  });

  it('starts afresh rather than end at once when a side has no units', () => {
    expect(resumable({ units: [] })).toBe(false);
    expect(resumable({ units: [unit(0)] })).toBe(false);
    expect(resumable({ units: [unit(1), unit(1)] })).toBe(false);
  });
});
