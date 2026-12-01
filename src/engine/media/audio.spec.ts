import { afterEach, describe, expect, it, vi } from 'vitest';

import { AudioManager, positionalMix } from './audio';

describe('positionalMix', () => {
  it('plays a sound at the centre of the view at full volume, unpanned', () => {
    expect(positionalMix(400, 300, 800, 600)).toEqual({ volume: 1, pan: 0 });
  });

  it('pans towards the side the sound comes from and fades with distance', () => {
    const left = positionalMix(0, 300, 800, 600)!;
    const right = positionalMix(800, 300, 800, 600)!;
    expect(left.pan).toBeCloseTo(-0.8);
    expect(right.pan).toBeCloseTo(0.8);
    expect(left.volume).toBeCloseTo(1 - 1 / 1.6);
  });

  it('is silent far off-screen', () => {
    expect(positionalMix(2000, 300, 800, 600)).toBeNull();
  });
});

describe('AudioManager', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads nothing until it is used', () => {
    const fetchSpy = vi.fn((url: string) =>
      Promise.reject(new Error(`offline: ${url}`))
    );
    vi.stubGlobal('fetch', fetchSpy);
    const audio = new AudioManager({
      soundsUrl: '/sounds.json',
      soundUrl: (n) => `/${n}.wav`,
      tracksUrl: '/tracks.json',
      trackUrl: (t) => `/track${t}.ogg`,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    audio.setVolumes(50, 50);
    expect(fetchSpy.mock.calls.map(([url]) => url).sort()).toEqual([
      '/sounds.json',
      '/tracks.json',
    ]);
  });
});
