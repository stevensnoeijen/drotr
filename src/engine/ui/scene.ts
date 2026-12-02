import { Container } from 'pixi.js';

/** Handles a key press; returns true when it used the key. */
export type KeyHandler = (e: KeyboardEvent) => boolean | void;

/**
 * One screen of the UI: a display tree plus the key handlers, per-frame
 * updates and clean-ups that belong to it. A scene is built once, shown by the
 * {@link SceneManager} and destroyed when it is replaced.
 */
export class Scene {
  /** The scene's display tree, in logical (stage) pixels. */
  readonly view = new Container();
  private keys: KeyHandler[] = [];
  private ticks: ((dtMs: number) => void)[] = [];
  private cleanups: (() => void)[] = [];
  private named = new Map<string, () => unknown>();
  private regions = new Map<
    string,
    () => { x: number; y: number; w: number; h: number } | null
  >();
  private dead = false;

  constructor(
    /** Name the scene goes by (for dev hooks and debugging). */
    readonly name = 'scene'
  ) {}

  /**
   * Adds a key handler. Handlers added later run first, so a dialog opened on
   * top of a scene sees keys before the scene does. Returns a remover.
   */
  onKey(fn: KeyHandler): () => void {
    this.keys.push(fn);
    return () => {
      this.keys = this.keys.filter((k) => k !== fn);
    };
  }

  /** Runs `fn` every frame with the elapsed milliseconds. Returns a remover. */
  onTick(fn: (dtMs: number) => void): () => void {
    this.ticks.push(fn);
    return () => {
      this.ticks = this.ticks.filter((t) => t !== fn);
    };
  }

  /** Runs `fn` when the scene is destroyed. */
  onDestroy(fn: () => void) {
    this.cleanups.push(fn);
  }

  /**
   * Names an action the scene can perform (pressing a menu item, closing a
   * dialog), so tests and tools can trigger it without pointer input.
   */
  action(name: string, fn: () => unknown) {
    this.named.set(name, fn);
  }

  /** The names of the scene's actions. */
  actions(): string[] {
    return [...this.named.keys()];
  }

  /** Performs a named action; false when the scene has none by that name. */
  perform(name: string): boolean {
    const fn = this.named.get(name);
    if (!fn) return false;
    fn();
    return true;
  }

  /**
   * Names a part of the scene (a button, a title) and where it is in logical
   * pixels, null while it is not shown, so tests and tools can find it.
   */
  region(
    name: string,
    where: () => { x: number; y: number; w: number; h: number } | null
  ) {
    this.regions.set(name, where);
  }

  /** Where a named part is now, or null when it is not shown or unknown. */
  regionOf(name: string) {
    return this.regions.get(name)?.() ?? null;
  }

  /** The names of the parts shown now. */
  shownRegions(): string[] {
    return [...this.regions.keys()].filter((k) => this.regionOf(k));
  }

  /** Offers a key press to the handlers, newest first. */
  key(e: KeyboardEvent): boolean {
    for (const k of [...this.keys].reverse()) {
      if (k(e)) return true;
    }
    return false;
  }

  update(dtMs: number) {
    for (const t of [...this.ticks]) t(dtMs);
  }

  get destroyed() {
    return this.dead;
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    for (const c of this.cleanups.splice(0)) c();
    this.keys = [];
    this.ticks = [];
    this.named.clear();
    this.regions.clear();
    this.view.destroy({ children: true });
  }
}
