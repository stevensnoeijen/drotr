/** Where a game's sounds and music live. */
export interface AudioCatalog {
  /** URL of a JSON array of sound names; a sound's id is its index. */
  soundsUrl: string;
  /** URL of the sound file called `name`. */
  soundUrl(name: string): string;
  /** URL of a JSON array of the music track numbers that exist (no music without it). */
  tracksUrl?: string;
  /** URL of one music track. */
  trackUrl(track: number): string;
}

/** Volume and stereo pan of a sound at a screen position, or null when it is too far off-screen to hear. */
export function positionalMix(
  screenX: number,
  screenY: number,
  viewW: number,
  viewH: number
): { volume: number; pan: number } | null {
  const dx = (screenX - viewW / 2) / (viewW / 2);
  const dy = (screenY - viewH / 2) / (viewH / 2);
  const d = Math.hypot(dx, dy);
  if (d > 1.6) return null;
  return { volume: Math.max(0.15, 1 - d / 1.6), pan: dx * 0.8 };
}

const fetchJson = async <T>(url: string): Promise<T> =>
  (await fetch(url)).json() as Promise<T>;

/** The music playing, and whether a list played once through is over. */
interface Music {
  el: HTMLAudioElement;
  key: string;
  over?: boolean;
}

/**
 * Sound effects through Web Audio and music through a looping `<audio>`
 * element. Nothing loads until it is first used; browsers only start sound
 * after a user gesture, so the first pointer or key press unlocks it.
 */
export class AudioManager {
  private ctx?: AudioContext;
  private sfxGain?: GainNode;
  private ids: string[] = [];
  private tracks: number[] = [];
  private buffers = new Map<number, Promise<AudioBuffer | null>>();
  private named = new Map<string, Promise<AudioBuffer | null>>();
  private music?: Music;
  private volumes = { sfx: 0.5, music: 0.5 };
  private loaded?: Promise<void>;

  constructor(private readonly catalog: AudioCatalog) {}

  /** Loads the sound and track lists and listens for the unlocking gesture (once). */
  private ready(): Promise<void> {
    if (!this.loaded) {
      const tracks = this.catalog.tracksUrl
        ? fetchJson<number[]>(this.catalog.tracksUrl).catch(() => [])
        : Promise.resolve([]);
      this.loaded = Promise.all([
        fetchJson<string[]>(this.catalog.soundsUrl),
        tracks,
      ])
        .then(([ids, available]) => {
          this.ids = ids;
          this.tracks = available;
        })
        .catch(() => undefined);
      if (typeof addEventListener === 'function') {
        const unlock = () => {
          this.context();
          void this.ctx?.resume();
          if (this.music && !this.music.over) {
            this.music.el.play().catch(() => undefined);
          }
        };
        addEventListener('pointerdown', unlock);
        addEventListener('keydown', unlock);
      }
    }
    return this.loaded;
  }

  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.sfxGain.gain.value = this.volumes.sfx;
    }
    return this.ctx;
  }

  /** Effect and music volumes, 0..100 each. */
  setVolumes(sfx: number, music: number): void {
    void this.ready();
    this.volumes = { sfx: sfx / 100, music: music / 100 };
    if (this.sfxGain) this.sfxGain.gain.value = this.volumes.sfx;
    if (this.music) this.music.el.volume = this.volumes.music;
  }

  /**
   * Drops the decoded sounds, so the next `play` fetches them again from
   * `soundUrl`: for when the URLs change, e.g. another language's voices.
   */
  forgetSounds(): void {
    this.buffers.clear();
    this.named.clear();
  }

  private async decode(name: string): Promise<AudioBuffer> {
    const data = await (await fetch(this.catalog.soundUrl(name))).arrayBuffer();
    return this.context().decodeAudioData(data);
  }

  private load(id: number): Promise<AudioBuffer | null> {
    let b = this.buffers.get(id);
    if (!b) {
      b = this.ready()
        .then(() => {
          const name = this.ids[id];
          return name ? this.decode(name) : null;
        })
        .catch(() => null);
      this.buffers.set(id, b);
    }
    return b;
  }

  private loadNamed(name: string): Promise<AudioBuffer | null> {
    let b = this.named.get(name);
    if (!b) {
      b = this.ready()
        .then(() => this.decode(name))
        .catch(() => null);
      this.named.set(name, b);
    }
    return b;
  }

  /** Plays sound `id` at `volume` (0..1), panned -1 (left) .. 1 (right). */
  play(id: number, volume = 1, pan = 0): void {
    if (this.volumes.sfx <= 0) return;
    void this.load(id).then((buf) => this.start(buf, volume, pan));
  }

  /**
   * A camera shutter, made here rather than loaded: two short bursts of high-passed noise, a click and a
   * lower clack 70 ms after. Follows the effect volume like the other sounds.
   */
  playShutter(): void {
    if (this.volumes.sfx <= 0) return;
    const ctx = this.context();
    if (ctx.state !== 'running') return;
    const burst = (
      at: number,
      seconds: number,
      cutoff: number,
      gain: number
    ) => {
      const n = Math.floor(ctx.sampleRate * seconds);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const data = buf.getChannelData(0);
      // White noise that dies away fast.
      for (let i = 0; i < n; i++)
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = cutoff;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(hp).connect(g).connect(this.sfxGain!);
      src.start(ctx.currentTime + at);
    };
    burst(0, 0.03, 2500, 0.9);
    burst(0.07, 0.05, 900, 0.7);
  }

  /** Plays a sound that has no id in the sound list, by the name `soundUrl` resolves (e.g. `extras/01`). */
  playNamed(name: string, volume = 1, pan = 0): void {
    if (this.volumes.sfx <= 0) return;
    void this.loadNamed(name).then((buf) => this.start(buf, volume, pan));
  }

  private start(buf: AudioBuffer | null, volume: number, pan: number): void {
    if (!buf || !this.ctx || this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(g).connect(p).connect(this.sfxGain!);
    src.start();
  }

  /** Plays a sound from a screen position: only near the view, panned and quieter with distance. */
  playAt(
    id: number,
    screenX: number,
    screenY: number,
    viewW: number,
    viewH: number
  ): void {
    const mix = positionalMix(screenX, screenY, viewW, viewH);
    if (mix) this.play(id, mix.volume, mix.pan);
  }

  /**
   * Plays one music track, or a cycle of tracks, of those that exist: over
   * and over, or with `once` a single time through, then silence. Asking for
   * the music already playing (or played out) changes nothing.
   */
  playMusic(tracks: number[], { once = false } = {}): void {
    void this.ready().then(() => {
      const have = tracks.filter((t) => this.tracks.includes(t));
      const key = `${have.join(',')}${once ? ' once' : ''}`;
      if (this.music?.key === key) return;
      this.music?.el.pause();
      this.music = undefined;
      if (!have.length) return;
      let i = 0;
      const el = new Audio();
      el.volume = this.volumes.music;
      const music: Music = { el, key };
      const next = () => {
        if (once && i === have.length) {
          music.over = true;
          return;
        }
        el.src = this.catalog.trackUrl(have[i % have.length]);
        i++;
        el.play().catch(() => undefined);
      };
      el.onended = next;
      this.music = music;
      next();
    });
  }

  stopMusic(): void {
    this.music?.el.pause();
    this.music = undefined;
  }
}
