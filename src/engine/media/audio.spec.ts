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

  describe('music', () => {
    /** A stand-in `<audio>` that records what it plays and can be ended. */
    class FakeAudio {
      static all: FakeAudio[] = [];
      src = '';
      volume = 1;
      played: string[] = [];
      onended: (() => void) | null = null;
      constructor() {
        FakeAudio.all.push(this);
      }
      play() {
        this.played.push(this.src);
        return Promise.resolve();
      }
      pause() {}
      end() {
        this.onended?.();
      }
    }
    const setup = async () => {
      FakeAudio.all = [];
      vi.stubGlobal('Audio', FakeAudio);
      // A click unlocks the sound, which makes an AudioContext.
      vi.stubGlobal(
        'AudioContext',
        class {
          destination = {};
          createGain() {
            return { connect() {}, gain: { value: 0 } };
          }
          resume() {
            return Promise.resolve();
          }
        }
      );
      vi.stubGlobal('fetch', (url: string) =>
        Promise.resolve({
          json: () => Promise.resolve(url === '/tracks.json' ? [5, 6, 7] : []),
        })
      );
      const audio = new AudioManager({
        soundsUrl: '/sounds.json',
        soundUrl: (n) => `/${n}.wav`,
        tracksUrl: '/tracks.json',
        trackUrl: (t) => `/track${t}.ogg`,
      });
      return audio;
    };
    const settle = () => new Promise((r) => setTimeout(r, 0));

    it('repeats the music by default, cycling through the tracks', async () => {
      const audio = await setup();
      audio.playMusic([5, 6]);
      await settle();
      const [el] = FakeAudio.all;
      el.end();
      el.end();
      expect(el.played).toEqual(['/track5.ogg', '/track6.ogg', '/track5.ogg']);
    });

    it('plays music asked for once a single time, and not again on a click', async () => {
      const audio = await setup();
      audio.playMusic([7], { once: true });
      await settle();
      const [el] = FakeAudio.all;
      el.end();
      dispatchEvent(new Event('pointerdown'));
      audio.playMusic([7], { once: true });
      await settle();
      expect(FakeAudio.all).toHaveLength(1);
      expect(el.played).toEqual(['/track7.ogg']);
    });
  });
});
