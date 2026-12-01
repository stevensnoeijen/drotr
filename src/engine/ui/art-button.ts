import { Container, Sprite, type FederatedPointerEvent } from 'pixi.js';

import type { ArtLibrary, Rect } from '../assets/art-library';

/** Which image a button shows. */
export type ButtonFrame = 'normal' | 'hover' | 'pressed' | 'disabled';

/**
 * Pointer state of a button: hovered, held down, disabled. A click is a
 * release over the button after a press on it, as with a native button.
 */
export class ButtonModel {
  over = false;
  down = false;
  disabled = false;

  get frame(): ButtonFrame {
    if (this.disabled) return 'disabled';
    if (this.down && this.over) return 'pressed';
    return this.over ? 'hover' : 'normal';
  }

  enter() {
    this.over = true;
  }

  leave() {
    this.over = false;
  }

  press() {
    if (!this.disabled) this.down = true;
  }

  /** Releases the pointer; true when that completes a click. */
  release(inside = this.over): boolean {
    const click = this.down && inside && !this.disabled;
    this.down = false;
    return click;
  }

  setDisabled(d: boolean) {
    this.disabled = d;
    if (d) this.down = false;
  }
}

/** Whether a key press matches a hotkey (letters ignore case). */
export const matchesHotkey = (hotkey: string | undefined, key: string) =>
  !!hotkey && hotkey.toLowerCase() === key.toLowerCase();

export interface ArtButtonOptions<N extends string> {
  art: ArtLibrary<N>;
  sheet: N;
  x: number;
  y: number;
  normal: Rect;
  /** Image under the pointer (default: normal). */
  hover?: Rect;
  /** Image while held down (default: hover). */
  pressed?: Rect;
  /** Image when disabled (default: normal, dimmed). */
  disabled?: Rect;
  /** Key that clicks the button (`KeyboardEvent.key`, letters ignore case). */
  hotkey?: string;
  /** Plays the click sound. */
  sound?: () => void;
  onClick?: () => void;
}

/**
 * A button drawn from art rectangles: normal, hover, pressed and disabled
 * images, an optional hotkey and a click sound, like the original game's
 * buttons (one position and a set of source rectangles each).
 */
export class ArtButton<N extends string = string> extends Container {
  readonly model = new ButtonModel();
  private sprite: Sprite;

  constructor(private readonly opts: ArtButtonOptions<N>) {
    super();
    this.position.set(opts.x, opts.y);
    this.sprite = new Sprite(opts.art.texture(opts.sheet, opts.normal));
    this.addChild(this.sprite);
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.on('pointerover', () => this.apply(() => this.model.enter()));
    this.on('pointerout', () => this.apply(() => this.model.leave()));
    this.on('pointerdown', (e: FederatedPointerEvent) => {
      if (e.button === 0) this.apply(() => this.model.press());
    });
    this.on('pointerup', () => {
      if (this.model.release(true)) this.click();
      this.refresh();
    });
    this.on('pointerupoutside', () => {
      this.model.release(false);
      this.refresh();
    });
  }

  get disabled() {
    return this.model.disabled;
  }

  set disabled(d: boolean) {
    this.model.setDisabled(d);
    this.refresh();
  }

  /** Clicks the button if it is enabled (sound, then the action). */
  click() {
    if (this.model.disabled) return;
    this.opts.sound?.();
    this.opts.onClick?.();
  }

  /** Clicks the button when `key` is its hotkey; true when it did. */
  handleKey(key: string): boolean {
    if (this.model.disabled || !matchesHotkey(this.opts.hotkey, key)) {
      return false;
    }
    this.click();
    return true;
  }

  private apply(fn: () => void) {
    fn();
    this.refresh();
  }

  private refresh() {
    if (this.destroyed) return;
    const o = this.opts;
    const frame = this.model.frame;
    const src =
      frame === 'disabled'
        ? (o.disabled ?? o.normal)
        : frame === 'pressed'
          ? (o.pressed ?? o.hover ?? o.normal)
          : frame === 'hover'
            ? (o.hover ?? o.normal)
            : o.normal;
    this.sprite.texture = o.art.texture(o.sheet, src);
    this.sprite.alpha = frame === 'disabled' && !o.disabled ? 0.45 : 1;
  }
}
