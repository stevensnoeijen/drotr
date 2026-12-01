import { Container, Sprite, type Texture } from 'pixi.js';

/** One tile drawn over the map, at tile coordinates. */
export interface OverlayTile {
  x: number;
  y: number;
  texture: Texture;
}

/** Tiles drawn over a baked tile layer where the map changes, e.g. open gates. */
export interface TileOverlay {
  readonly view: Container;
  /** Replaces the tiles shown. */
  set(tiles: Iterable<OverlayTile>): void;
  destroy(): void;
}

export function createTileOverlay(tilePx: number): TileOverlay {
  const view = new Container();
  return {
    view,
    set(tiles) {
      for (const c of view.removeChildren()) c.destroy();
      for (const t of tiles) {
        const s = new Sprite(t.texture);
        s.position.set(t.x * tilePx, t.y * tilePx);
        view.addChild(s);
      }
    },
    destroy() {
      view.destroy({ children: true });
    },
  };
}
