import { Container, Sprite, type Texture } from 'pixi.js';

/**
 * A pool of sprites for short-lived things drawn anew every frame (shots,
 * effects). Each frame the caller draws what is live between `begin` and
 * `end`; sprites are reused in draw order, so later draws lie on top, and
 * the ones not drawn are hidden rather than destroyed. The pool only grows to
 * the most sprites drawn in one frame, and `destroy` frees them all.
 */
export interface SpritePool {
  readonly view: Container;
  /** Starts a frame: every sprite is free again. */
  begin(): void;
  /** Shows `texture` centred on (x, y) with the next free sprite. */
  draw(texture: Texture, x: number, y: number): void;
  /** Hides the sprites this frame did not use. */
  end(): void;
  /** Sprites the pool holds, for leak checks. */
  readonly size: number;
  /** Sprites drawn this frame. */
  readonly drawn: number;
  destroy(): void;
}

export function createSpritePool(): SpritePool {
  const view = new Container();
  const sprites: Sprite[] = [];
  let used = 0;
  return {
    view,
    begin() {
      used = 0;
    },
    draw(texture, x, y) {
      let s = sprites[used];
      if (!s) {
        s = new Sprite();
        s.anchor.set(0.5);
        view.addChild(s);
        sprites.push(s);
      }
      s.texture = texture;
      s.position.set(Math.round(x), Math.round(y));
      s.visible = true;
      used++;
    },
    end() {
      for (let i = used; i < sprites.length; i++) sprites[i].visible = false;
    },
    get size() {
      return sprites.length;
    },
    get drawn() {
      return used;
    },
    destroy() {
      sprites.length = 0;
      view.destroy({ children: true });
    },
  };
}
