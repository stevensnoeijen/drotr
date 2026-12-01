import { Application, Container } from 'pixi.js';

import { SceneManager } from './scene-manager';

/**
 * Scale of a `width` x `height` screen fitted inside a `viewW` x `viewH`
 * view, never below `min` (the original screen is not shrunk below 1:1).
 */
export const fitScale = (
  viewW: number,
  viewH: number,
  width: number,
  height: number,
  min = 1
) => Math.max(min, Math.min(viewW / width, viewH / height));

export interface StageOptions {
  /** Logical size of the screen, in original pixels (default 640x480). */
  width?: number;
  height?: number;
  /** Fade length per half, see {@link SceneManager}. */
  fadeMs?: number;
}

/**
 * A fixed-size logical screen (640x480 by default) drawn with Pixi and scaled
 * up on the page. Scenes are laid out in logical pixels; the renderer draws at
 * the on-screen resolution, so art textures (nearest-neighbour) stay crisp
 * pixels while vector text stays sharp. The canvas is transparent: scenes
 * paint their own backgrounds, so a stage can also sit over other content.
 */
export class UiStage {
  readonly root = new Container();
  readonly scenes: SceneManager;
  private shown = true;
  private keyListener = (e: KeyboardEvent) => {
    if (this.shown && this.scenes.key(e)) e.preventDefault();
  };

  private constructor(
    readonly app: Application,
    readonly width: number,
    readonly height: number,
    fadeMs?: number
  ) {
    this.scenes = new SceneManager(this.root, { width, height }, fadeMs);
    app.stage.addChild(this.root);
    app.ticker.add((t) => this.scenes.update(t.deltaMS));
    addEventListener('keydown', this.keyListener);
  }

  /** Creates a stage whose canvas is appended to `host`. */
  static async create(
    host: HTMLElement,
    { width = 640, height = 480, fadeMs }: StageOptions = {}
  ): Promise<UiStage> {
    const app = new Application();
    await app.init({
      width,
      height,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: false,
      resolution: devicePixelRatio || 1,
    });
    const canvas = app.canvas;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    host.appendChild(canvas);
    const stage = new UiStage(app, width, height, fadeMs);
    stage.layout(1);
    return stage;
  }

  get canvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  /**
   * Sizes the canvas for `scale` screen pixels per logical pixel. With
   * `cssScaled` false the canvas keeps its logical CSS size (for a parent that
   * is itself CSS-transformed by `scale`) and only renders at the higher
   * resolution.
   */
  layout(scale: number, cssScaled = true) {
    const res = Math.max(1, scale * (devicePixelRatio || 1));
    this.app.renderer.resize(this.width, this.height, res);
    const css = cssScaled ? scale : 1;
    this.canvas.style.width = `${this.width * css}px`;
    this.canvas.style.height = `${this.height * css}px`;
  }

  /**
   * Uses a CSS cursor (e.g. `url(...) x y, auto`) everywhere on the stage, also
   * over interactive objects, the way the game draws its own cursor sprite.
   */
  setCursor(css: string) {
    const styles = this.app.renderer.events.cursorStyles;
    styles.default = css;
    styles.pointer = css;
    this.canvas.style.cursor = css;
  }

  /** A CSS filter over the whole stage (brightness, contrast, ...). */
  setFilter(css: string) {
    this.canvas.style.filter = css;
  }

  /** Shows or hides the stage; a hidden stage does not render or take keys. */
  setVisible(visible: boolean) {
    if (visible === this.shown) return;
    this.shown = visible;
    this.canvas.style.display = visible ? 'block' : 'none';
    if (visible) this.app.ticker.start();
    else this.app.ticker.stop();
  }

  get visible() {
    return this.shown;
  }

  /**
   * Where a logical rectangle is on the page, in client pixels (for tests and
   * tools that drive the stage with real pointer input).
   */
  clientRect(r: { x: number; y: number; w: number; h: number }) {
    const box = this.canvas.getBoundingClientRect();
    const sx = box.width / this.width;
    const sy = box.height / this.height;
    return {
      x: box.left + r.x * sx,
      y: box.top + r.y * sy,
      w: r.w * sx,
      h: r.h * sy,
    };
  }

  destroy() {
    removeEventListener('keydown', this.keyListener);
    this.scenes.destroy();
    this.app.destroy(true, { children: true });
  }
}
