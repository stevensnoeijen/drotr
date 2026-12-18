import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import type { AssetManifest } from '../data/asset-manifest';
import {
  battleTrack,
  councilVisits,
  GROUP_ORDER_VOICES,
  musicFor,
  orderVoice,
  SFX,
} from './sounds';

describe('sounds', () => {
  it('acknowledges an order with the unit type’s own voice', () => {
    expect(orderVoice(5)).toBe(0x5a); // juggernaut
    expect(orderVoice(6)).toBe(0x57); // catapult
    expect(orderVoice(7)).toBe(0x58); // cannon
    expect([0x4b, 0x4c, 0x4f, 0x51]).toContain(orderVoice(1, () => 0.99));
    expect([0x4d, 0x4e, 0x50, 0x52]).toContain(orderVoice(0, () => 0));
    expect(GROUP_ORDER_VOICES).toHaveLength(15);
  });

  it('fires the catapult with the original’s thud in every language, not the Dutch dub’s voice line', () => {
    const read = (file: string) =>
      JSON.parse(readFileSync(`public/assets/${file}`, 'utf8'));
    const ids = read('shared/sound-ids.json') as string[];
    expect(ids[SFX.catapultFire]).toBe('Battle/29');
    const { localized } = read('manifest.json') as AssetManifest;
    expect(localized).not.toHaveProperty(['audio/battle/29.wav']);
    expect(existsSync('public/assets/shared/audio/battle/29.wav')).toBe(true);
  });

  it('picks the battle music by county (FUN_00423bb0)', () => {
    expect(battleTrack(3)).toBe(3); // Fagaras
    expect(battleTrack(1)).toBe(4); // Brasov
    expect(battleTrack(11)).toBe(2); // Tirgo
  });

  it('stops the music while a film plays and starts the council music after it', () => {
    expect(musicFor('council', false)).toEqual({ tracks: [5] });
    expect(musicFor('council', true)).toBeNull(); // a battle film shows over the council
    expect(musicFor('battle', true, 3)).toBeNull();
    expect(musicFor('intro', false)).toBeNull();
    expect(musicFor('battle', false, 3)).toEqual({ tracks: [3] });
    expect(musicFor('menu', false)).toEqual({ tracks: [2] });
  });

  it('plays the next of tracks 5, 6 and 8 at each opening of the council, and repeats it (FUN_00423b10)', () => {
    expect(
      [0, 1, 2, 3].map((v) => musicFor('council', false, undefined, v))
    ).toEqual([
      { tracks: [5] },
      { tracks: [6] },
      { tracks: [8] },
      { tracks: [5] },
    ]);
  });

  it('counts an opening of the council each time it is shown after another screen', () => {
    const visit = councilVisits();
    const shown = [
      'intro',
      'menu',
      'council',
      'council',
      'battle',
      'council',
      'menu',
      'credits',
      'council',
    ] as const;
    expect(shown.map((s) => visit(s))).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 2]);
  });

  it('plays the credits music, track 7, only once (0x41d317)', () => {
    expect(musicFor('credits', false)).toEqual({ tracks: [7], once: true });
  });
});
