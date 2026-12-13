import { Container, Sprite, type Texture } from 'pixi.js';

import type { Rect } from '../assets/art-library';
import type { Point } from '../grid/pathfinding';
import type { Anim, UnitEntity } from '../units/entity';

/**
 * One animation of a unit sheet: its frame count and the top-left of its
 * frame grid per team.
 */
export interface SheetState {
  frames: number;
  base: [number, number][];
  /**
   * Rows of the grid: 8, one per facing (the default), or 1 for an
   * animation drawn the same way whatever way the unit faces.
   */
  rows?: 1 | 8;
}

/**
 * A unit sprite sheet in an atlas: square frames of `size` pixels, one
 * state per animation (walk, attack, die). In a state's grid, columns are
 * frames and rows are the 8 facings (or a single row, see `rows`).
 */
export interface UnitSheet {
  size: number;
  states: SheetState[];
}

/** Rows per state: one per facing. */
const FACINGS = 8;

/**
 * Where a frame lies in the atlas. An animation without frames falls back to
 * the first state. A team without a grid of its own uses team 0's as it is;
 * one whose grid would run past the atlas end (`atlasHeight`) borrows team
 * 0's and is drawn tinted.
 */
export function frameSource(
  sheet: UnitSheet,
  anim: Anim,
  team: number,
  frame: number,
  facing: number,
  atlasHeight: number
): { rect: Rect; tinted: boolean } {
  const st = sheet.states[anim]?.frames ? sheet.states[anim] : sheet.states[0];
  const rows = st.rows ?? FACINGS;
  const own = st.base[team] ?? st.base[0];
  const fits = own[1] + sheet.size * rows <= atlasHeight;
  const [x, y] = fits ? own : st.base[0];
  return {
    rect: {
      x: x + sheet.size * frame,
      y: y + sheet.size * (rows === 1 ? 0 : facing),
      w: sheet.size,
      h: sheet.size,
    },
    tinted: !fits && team !== 0,
  };
}

export interface SpriteAnimatorOptions {
  /** The sheet of a unit type, or undefined for a type with no sprites. */
  sheet: (type: number) => UnitSheet | undefined;
  /** A texture for a rectangle of the atlas. */
  texture: (r: Rect) => Texture;
  atlasHeight: number;
  /** Tint for a team drawn with team 0's rows. */
  teamTint?: number;
  /** Where a unit's sprite is centred; its position by default. */
  centre?: (e: AnimatedUnit) => Point;
  /**
   * A decoration to draw on a unit's sprite, or undefined for none. It
   * follows the unit and is destroyed with it.
   */
  decoration?: (e: AnimatedUnit) => SpriteDecoration | undefined;
}

/**
 * A small extra picture drawn with a unit's sprite (a team flag): the atlas
 * rectangle to show and where its top-left lies, in pixels from the top-left
 * of the unit's sprite frame.
 */
export interface SpriteDecoration {
  rect: Rect;
  dx: number;
  dy: number;
}

/** A unit the animator can draw. */
export type AnimatedUnit = Required<Pick<UnitEntity, 'position' | 'unit'>> &
  Pick<UnitEntity, 'dying'>;

/**
 * Draws units as sprites from their sheets: the frame for their animation
 * and facing, centred on their position (or `centre`), sorted so lower units overlap
 * higher ones and corpses lie under the living. It owns one sprite per unit
 * and destroys the sprite of any unit it is no longer given.
 */
export interface SpriteAnimator<E extends AnimatedUnit> {
  readonly view: Container;
  /**
   * Updates the sprites of `units` (all units to draw this frame) and
   * destroys those of units no longer among them. `visible` hides units
   * without dropping their sprites.
   */
  sync(units: Iterable<E>, visible?: (e: E) => boolean): void;
  /** Destroys one unit's sprite now (e.g. when it is removed from the world). */
  remove(e: E): void;
  /** Number of sprites alive (decorations included), for leak checks. */
  readonly count: number;
  destroy(): void;
}

export function createSpriteAnimator<E extends AnimatedUnit>(
  opts: SpriteAnimatorOptions
): SpriteAnimator<E> {
  const view = new Container();
  view.sortableChildren = true;
  const sprites = new Map<E, Sprite>();
  const decorations = new Map<E, Sprite>();
  const tint = opts.teamTint ?? 0xff8080;
  const centre = opts.centre ?? ((e: AnimatedUnit) => e.position);
  const remove = (e: E) => {
    sprites.get(e)?.destroy();
    sprites.delete(e);
    decorations.get(e)?.destroy();
    decorations.delete(e);
  };
  return {
    view,
    get count() {
      return sprites.size + decorations.size;
    },
    sync(units, visible = () => true) {
      const seen = new Set<E>();
      for (const e of units) {
        const sheet = opts.sheet(e.unit.type);
        if (!sheet) continue;
        seen.add(e);
        let s = sprites.get(e);
        if (!s) {
          s = new Sprite();
          view.addChild(s);
          sprites.set(e, s);
        }
        const u = e.unit;
        const src = frameSource(
          sheet,
          u.anim,
          u.side,
          u.frame,
          u.dir,
          opts.atlasHeight
        );
        s.texture = opts.texture(src.rect);
        s.tint = src.tinted ? tint : 0xffffff;
        s.visible = visible(e);
        const c = centre(e);
        s.position.set(c.x - sheet.size / 2, c.y - sheet.size / 2);
        s.zIndex = e.dying !== undefined ? -1 : e.position.y;
        const deco = opts.decoration?.(e);
        let d = decorations.get(e);
        if (!deco) {
          d?.destroy();
          decorations.delete(e);
        } else {
          if (!d) {
            d = new Sprite();
            view.addChild(d);
            decorations.set(e, d);
          }
          d.texture = opts.texture(deco.rect);
          d.visible = s.visible;
          d.position.set(s.x + deco.dx, s.y + deco.dy);
          // Just above its unit, whatever else shares the unit's depth.
          d.zIndex = s.zIndex + 0.001;
        }
      }
      for (const e of [...sprites.keys()]) if (!seen.has(e)) remove(e);
    },
    remove,
    destroy() {
      sprites.clear();
      decorations.clear();
      view.destroy({ children: true });
    },
  };
}
