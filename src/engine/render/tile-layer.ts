import {
  Container,
  RenderTexture,
  Sprite,
  type Renderer,
  type Texture,
} from 'pixi.js';

/** Renders `content` into a new texture of `width` x `height` pixels. */
export type Bake = (
  content: Container,
  width: number,
  height: number
) => Texture;

/**
 * A bake that draws with a Pixi renderer into a render texture. With
 * `mipmaps` the texture stays pixel-exact when scaled up but is averaged when
 * scaled down, so fine patterns such as a checker read as an even tone
 * instead of shimmering or vanishing.
 */
export const rendererBake =
  (renderer: Renderer, { mipmaps = false } = {}): Bake =>
  (content, width, height) => {
    const target = RenderTexture.create({
      width,
      height,
      autoGenerateMipmaps: mipmaps,
    });
    if (mipmaps) {
      target.source.magFilter = 'nearest';
      target.source.minFilter = 'linear';
      target.source.mipmapFilter = 'linear';
    }
    renderer.render({ container: content, target });
    if (mipmaps) target.source.updateMipmaps();
    return target;
  };

export interface TileLayerOptions {
  /** Tiles across and down. */
  columns: number;
  rows: number;
  /** Size of a tile in pixels. */
  tilePx: number;
  /** Tiles per side of a baked chunk. */
  chunkTiles?: number;
  /** The texture of tile (x, y). */
  texture: (x: number, y: number) => Texture;
  bake: Bake;
}

/** A static tile map, drawn once into chunk textures it owns. */
export interface TileLayer {
  readonly view: Container;
  /** Destroys the chunk sprites and their baked textures (not the tile textures). */
  destroy(): void;
}

/**
 * Bakes a tile grid into square chunk textures, so a big map is a handful of
 * sprites instead of one per tile.
 */
export function createTileLayer(opts: TileLayerOptions): TileLayer {
  const { columns, rows, tilePx, chunkTiles = 16 } = opts;
  const view = new Container();
  const baked: Texture[] = [];
  for (let cx = 0; cx < columns; cx += chunkTiles) {
    for (let cy = 0; cy < rows; cy += chunkTiles) {
      const w = Math.min(chunkTiles, columns - cx);
      const h = Math.min(chunkTiles, rows - cy);
      const chunk = new Container();
      for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) {
          const s = new Sprite(opts.texture(cx + x, cy + y));
          s.position.set(x * tilePx, y * tilePx);
          chunk.addChild(s);
        }
      }
      const texture = opts.bake(chunk, w * tilePx, h * tilePx);
      chunk.destroy({ children: true });
      baked.push(texture);
      const sprite = new Sprite(texture);
      sprite.position.set(cx * tilePx, cy * tilePx);
      view.addChild(sprite);
    }
  }
  return {
    view,
    destroy() {
      view.destroy({ children: true });
      for (const t of baked) t.destroy(true);
      baked.length = 0;
    },
  };
}
