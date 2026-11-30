/**
 * Sound and music, as the EXE does it:
 * - effects: 93 WAVs loaded in a fixed order by FUN_00424400 (id = index in /assets/sound-ids.json), played plainly
 *   (FUN_00424b90 / FUN_00424dd0) or positioned on the battle map (FUN_00424ca0 / FUN_00424bb0);
 * - music: CD audio tracks via MCI ("play cdaudio from N to N+1"): menu 2 (FUN_00423ae0), council cycles 5→6→8
 *   (FUN_00423b10), battles by county (FUN_00423bb0), track 7 from the menu input routine (credits here).
 * Volumes come from the Options sliders SFX (index 0) and CD-Audio (index 1), like DRACULA.CFG.
 */
export const SFX = {
  menuHover: 0x39, menuBack: 0x3c, menuClick: 0x53, newGame: 0x3b, continueGame: 0x3a,
  councilButton: 0x29, endWeek: 0x14, trainCancel: 0x20, trainCancelOther: 8,
  bowFire: [0x2b, 0x2c], catapultFire: 0x42, cannonFire: 0x2a, cannonExplode: 0x48, juggernaut: 0x4a,
  melee: [0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e], buildingHit: 0x38, gate: 0x3f,
} as const;
/** Training voice per unit kind (FUN_00433192). */
export const TRAIN_VOICE: Record<number, number> = { 0: 0x21, 1: 0x1d, 3: 0x1e, 5: 7, 6: 4, 7: 3, 8: 0x1f };
/**
 * Acknowledgement when a single selected unit gets a move/attack order, per unit type (FUN_00459970, called only from
 * the order handlers FUN_0044b430 / FUN_0044b830 when one unit is selected).
 */
export function orderVoice(type: number, rand = Math.random): number {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  switch (type) {
    case 1: return pick([0x4b, 0x4c, 0x4f, 0x51]);
    case 3: return pick([0x43, 0x44, 0x45, 0x46, 0x41, 0x47]);
    case 5: return 0x5a;
    case 6: return 0x57;
    case 7: return 0x58;
    default: return pick([0x4d, 0x4e, 0x50, 0x52]);
  }
}
/** Several units selected: one of 15 voices at random, not positioned (FUN_0044b730). */
export const GROUP_ORDER_VOICES = [0x43, 0x44, 0x45, 0x46, 0x47, 0x5a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f, 0x50, 0x51, 0x52, 0x59];

/** CD track for a battle in county `c` (FUN_00423bb0 switch). */
export const battleTrack = (c: number) => ([0, 3, 8].includes(c) ? 3 : [1, 2, 4, 10].includes(c) ? 4 : 2);
export const COUNCIL_TRACKS = [5, 6, 8];

class AudioManager {
  private ctx?: AudioContext; private ids: string[] = []; private buffers = new Map<number, Promise<AudioBuffer | null>>();
  private sfxGain?: GainNode; private musicGain?: GainNode; private tracks: number[] = [];
  private music?: { el: HTMLAudioElement; key: string }; private volumes = { sfx: 0.5, music: 0.5 };
  private ready: Promise<void>;
  constructor() {
    this.ready = Promise.all([fetch('/assets/sound-ids.json').then((r) => r.json()), fetch('/assets/music/tracks.json').then((r) => r.json()).catch(() => [])])
      .then(([ids, tracks]) => { this.ids = ids; this.tracks = tracks; }).catch(() => undefined);
    // browsers only start audio after a user gesture
    const unlock = () => { this.context(); this.ctx?.resume(); this.music?.el.play().catch(() => undefined); };
    addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
  }
  private context() {
    if (!this.ctx) { this.ctx = new AudioContext(); this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.ctx.destination); this.sfxGain.gain.value = this.volumes.sfx; }
    return this.ctx;
  }
  setVolumes(sfx: number, music: number) {
    this.volumes = { sfx: sfx / 100, music: music / 100 };
    if (this.sfxGain) this.sfxGain.gain.value = this.volumes.sfx;
    if (this.music) this.music.el.volume = this.volumes.music;
  }
  private load(id: number) {
    let b = this.buffers.get(id);
    if (!b) {
      b = this.ready.then(async () => { const f = this.ids[id]; if (!f) return null;
        const [dir, n] = f.split('/'); const data = await (await fetch(`/assets/audio/${dir.toLowerCase()}/${n}.wav`)).arrayBuffer();
        return this.context().decodeAudioData(data); }).catch(() => null);
      this.buffers.set(id, b);
    }
    return b;
  }
  /** Plain playback (FUN_00424b90). */
  play(id: number, volume = 1, pan = 0) {
    if (this.volumes.sfx <= 0) return;
    void this.load(id).then((buf) => {
      if (!buf || !this.ctx || this.ctx.state !== 'running') return;
      const src = this.ctx.createBufferSource(); src.buffer = buf;
      const g = this.ctx.createGain(); g.gain.value = volume; const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      src.connect(g).connect(p).connect(this.sfxGain!); src.start();
    });
  }
  /** Positioned playback (FUN_00424ca0): only near the view, panned and attenuated by distance from its centre. */
  playAt(id: number, screenX: number, screenY: number, viewW: number, viewH: number) {
    const dx = (screenX - viewW / 2) / (viewW / 2), dy = (screenY - viewH / 2) / (viewH / 2);
    const d = Math.hypot(dx, dy); if (d > 1.6) return;
    this.play(id, Math.max(0.15, 1 - d / 1.6), dx * 0.8);
  }
  /** Loop one CD track (or a cycle of tracks) if the ripped audio is available. */
  playMusic(tracks: number[]) {
    void this.ready.then(() => {
      const have = tracks.filter((t) => this.tracks.includes(t)); const key = have.join(',');
      if (this.music?.key === key) return;
      this.music?.el.pause(); this.music = undefined;
      if (!have.length) return;
      let i = 0; const el = new Audio(); el.volume = this.volumes.music;
      const next = () => { el.src = `/assets/music/track${String(have[i % have.length]).padStart(2, '0')}.ogg`; i++; el.play().catch(() => undefined); };
      el.onended = next; this.music = { el, key }; next();
    });
  }
  stopMusic() { this.music?.el.pause(); this.music = undefined; }
}
export const audio = new AudioManager();
if (import.meta.env.DEV) (window as unknown as { __audio: AudioManager }).__audio = audio; // dev-only hook for browser checks
