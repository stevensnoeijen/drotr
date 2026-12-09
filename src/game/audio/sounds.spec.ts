import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { battleTrack, GROUP_ORDER_VOICES, orderVoice, SFX } from './sounds';

describe('sounds', () => {
  it('acknowledges an order with the unit type’s own voice', () => {
    expect(orderVoice(5)).toBe(0x5a); // juggernaut
    expect(orderVoice(6)).toBe(0x57); // catapult
    expect(orderVoice(7)).toBe(0x58); // cannon
    expect([0x4b, 0x4c, 0x4f, 0x51]).toContain(orderVoice(1, () => 0.99));
    expect([0x4d, 0x4e, 0x50, 0x52]).toContain(orderVoice(0, () => 0));
    expect(GROUP_ORDER_VOICES).toHaveLength(15);
  });

  it('fires the catapult with its shot, not a voice, and keeps the shot out of the order voices', () => {
    const ids = JSON.parse(
      readFileSync('public/assets/shared/sound-ids.json', 'utf8')
    ) as string[];
    expect(ids[SFX.catapultFire]).toBe('Battle/27');
    const voices = [0, 1, 2, 3, 4, 5].map((i) => orderVoice(3, () => i / 6));
    expect(voices.map((id) => ids[id])).toContain('Battle/29');
    expect(voices).not.toContain(SFX.catapultFire);
  });

  it('picks the battle music by county (FUN_00423bb0)', () => {
    expect(battleTrack(3)).toBe(3); // Fagaras
    expect(battleTrack(1)).toBe(4); // Brasov
    expect(battleTrack(11)).toBe(2); // Tirgo
  });
});
