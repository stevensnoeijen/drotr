import { Container, Graphics } from 'pixi.js';

import type { Scene } from './scene';

/** How a scene change looks. */
export interface ShowOptions {
  /** Fade the old scene out to black and the new one in (default true). */
  fade?: boolean;
}

/**
 * Switches between scenes, one at a time. A switch fades the screen to black,
 * swaps the scenes and fades back in, the way the original game faded its
 * palette between screens. While fading out, input is blocked and a newer
 * switch request replaces a pending one; a request while fading in turns the
 * fade around from where it is.
 */
export class SceneManager {
  private layer = new Container();
  private cover = new Graphics();
  private scene: Scene | null = null;
  /** The scene waiting for the fade-out to finish (null: show nothing). */
  private pending: Scene | null | undefined;
  private phase: 'idle' | 'out' | 'in' = 'idle';
  private listeners: ((s: Scene | null) => void)[] = [];

  constructor(
    root: Container,
    size: { width: number; height: number },
    /** Length of each half of a fade (out, then in). */
    readonly fadeMs = 180
  ) {
    this.cover.rect(0, 0, size.width, size.height).fill(0x000000);
    this.cover.alpha = 0;
    this.cover.visible = false;
    // The cover takes the pointer while it is up, so nothing below reacts mid-fade.
    this.cover.eventMode = 'static';
    root.addChild(this.layer, this.cover);
  }

  /** The scene on screen (also while it fades). */
  get current(): Scene | null {
    return this.scene;
  }

  /** Whether a fade is running. */
  get fading(): boolean {
    return this.phase !== 'idle';
  }

  /** Calls `fn` whenever the current scene changes. Returns a remover. */
  onChange(fn: (s: Scene | null) => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  /** Shows `next` (null clears the screen), replacing the current scene. */
  show(next: Scene | null, { fade = true }: ShowOptions = {}) {
    if (next && next === this.scene && this.phase !== 'out') return;
    if (!fade || this.fadeMs <= 0) {
      this.dropPending();
      this.swap(next);
      this.setCover(0);
      this.phase = 'idle';
      return;
    }
    if (this.phase === 'out') {
      // Still fading out: the newest request wins.
      if (this.pending !== next) this.dropPending();
      this.pending = next;
      return;
    }
    if (!this.scene) {
      // Nothing to fade out: start black and fade the new scene in.
      this.swap(next);
      this.setCover(next ? 1 : 0);
      this.phase = next ? 'in' : 'idle';
      return;
    }
    this.pending = next;
    this.phase = 'out';
    this.setCover(this.cover.alpha);
  }

  /** Advances the fade and the current scene by `dtMs`. */
  update(dtMs: number) {
    const step = dtMs / this.fadeMs;
    if (this.phase === 'out') {
      const a = Math.min(1, this.cover.alpha + step);
      this.setCover(a);
      if (a >= 1) {
        const next = this.pending ?? null;
        this.pending = undefined;
        this.swap(next);
        this.phase = next ? 'in' : 'idle';
        if (!next) this.setCover(0);
      }
    } else if (this.phase === 'in') {
      const a = Math.max(0, this.cover.alpha - step);
      this.setCover(a);
      if (a <= 0) this.phase = 'idle';
    }
    this.scene?.update(dtMs);
  }

  /** Offers a key press to the current scene; ignored while it fades out. */
  key(e: KeyboardEvent): boolean {
    if (this.phase === 'out' || !this.scene) return false;
    return this.scene.key(e);
  }

  /** Destroys the current and any pending scene. */
  destroy() {
    this.dropPending();
    this.swap(null);
    this.listeners = [];
  }

  private swap(next: Scene | null) {
    if (this.scene === next) return;
    const old = this.scene;
    if (old) {
      this.layer.removeChild(old.view);
      old.destroy();
    }
    this.scene = next;
    if (next) this.layer.addChild(next.view);
    for (const l of [...this.listeners]) l(next);
  }

  private dropPending() {
    if (this.pending && this.pending !== this.scene) this.pending.destroy();
    this.pending = undefined;
  }

  private setCover(alpha: number) {
    this.cover.alpha = alpha;
    this.cover.visible = alpha > 0;
  }
}
