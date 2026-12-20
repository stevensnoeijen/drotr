import { Container, Sprite, Texture } from 'pixi.js';

import { Fog, type FogGrid } from '../grid/fog';
import type { Bake } from './tile-layer';

/** The black's alpha per fog level in `fogPixels`. */
const ALPHA: Record<number, number> = {
  [Fog.Seen]: 0,
  [Fog.Known]: 128,
  [Fog.Unexplored]: 255,
};

/**
 * Writes the fog as RGBA pixels (one per tile, row-major like ImageData), all
 * black: opaque where unexplored, half transparent on known land, which
 * halves its brightness, and clear where in sight.
 */
export function fogPixels(fog: FogGrid, out: Uint8ClampedArray): void {
  const n = fog.size;
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      const o = (y * n + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = 0;
      out[o + 3] = ALPHA[fog.cells[x * n + y]] ?? 0;
    }
  }
}

/** The fog as a texture of one pixel per tile, redrawn on demand. */
export interface FogTexture {
  readonly texture: Texture;
  /** Redraws the texture if the fog changed since the last call. */
  update(): void;
  destroy(): void;
}

/** A fog texture, one pixel per tile, blocky when scaled up. */
export function createFogTexture(fog: FogGrid): FogTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = fog.size;
  const ctx = canvas.getContext('2d');
  const image = ctx?.createImageData(fog.size, fog.size);
  const texture = Texture.from(canvas, true);
  texture.source.scaleMode = 'nearest';
  let drawn = -1;
  return {
    texture,
    update() {
      if (drawn === fog.version) return;
      drawn = fog.version;
      if (!ctx || !image) return;
      fogPixels(fog, image.data);
      ctx.putImageData(image, 0, 0);
      texture.source.update();
    },
    destroy() {
      texture.destroy(true);
    },
  };
}

export interface FogLayerOptions {
  /** Size of a tile in pixels. */
  tilePx: number;
  /** Tiles per side of a baked chunk. */
  chunkTiles?: number;
  bake: Bake;
  /**
   * The textures drawn on tile (x, y), bottom first, each stretched over the
   * whole tile. They may depend on the fog of the tile's 8 neighbours.
   */
  pieces: (x: number, y: number) => readonly Texture[];
}

/** The fog drawn over a map from per-tile pieces, baked in chunks. */
export interface FogLayer {
  readonly view: Container;
  /**
   * Re-bakes the chunks whose tiles, or their neighbours, changed since the
   * last call. Returns whether any tile changed.
   */
  update(): boolean;
  /** Destroys the chunk sprites and their baked textures (not the pieces). */
  destroy(): void;
}

/**
 * Draws the fog as the game's pieces per tile, baked into square chunk
 * textures like a tile layer. A chunk with no pieces has no texture. When the
 * fog changes only the chunks of the changed tiles and their neighbours are
 * baked again.
 */
export function createFogLayer(fog: FogGrid, opts: FogLayerOptions): FogLayer {
  const { tilePx, chunkTiles = 16 } = opts;
  const n = fog.size;
  const per = Math.ceil(n / chunkTiles);
  const view = new Container();
  const chunks: (Sprite | undefined)[] = [];
  const drawnCells = fog.cells.slice();
  let drawn = fog.version;

  function bakeChunk(ci: number, cj: number) {
    const x0 = ci * chunkTiles;
    const y0 = cj * chunkTiles;
    const w = Math.min(chunkTiles, n - x0);
    const h = Math.min(chunkTiles, n - y0);
    const content = new Container();
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < h; y++) {
        for (const t of opts.pieces(x0 + x, y0 + y)) {
          const s = new Sprite(t);
          s.position.set(x * tilePx, y * tilePx);
          s.setSize(tilePx);
          content.addChild(s);
        }
      }
    }
    const k = ci * per + cj;
    const old = chunks[k];
    if (content.children.length === 0) {
      content.destroy();
      if (old) {
        old.texture.destroy(true);
        old.destroy();
        chunks[k] = undefined;
      }
      return;
    }
    const texture = opts.bake(content, w * tilePx, h * tilePx);
    content.destroy({ children: true });
    if (old) {
      const replaced = old.texture;
      old.texture = texture;
      replaced.destroy(true);
      return;
    }
    const sprite = new Sprite(texture);
    sprite.position.set(x0 * tilePx, y0 * tilePx);
    view.addChild(sprite);
    chunks[k] = sprite;
  }

  for (let ci = 0; ci < per; ci++) {
    for (let cj = 0; cj < per; cj++) bakeChunk(ci, cj);
  }

  return {
    view,
    update() {
      if (drawn === fog.version) return false;
      drawn = fog.version;
      const dirty = new Set<number>();
      const { cells } = fog;
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] === drawnCells[i]) continue;
        drawnCells[i] = cells[i];
        const x = Math.floor(i / n);
        const y = i % n;
        for (let tx = Math.max(0, x - 1); tx <= Math.min(n - 1, x + 1); tx++) {
          for (
            let ty = Math.max(0, y - 1);
            ty <= Math.min(n - 1, y + 1);
            ty++
          ) {
            dirty.add(
              Math.floor(tx / chunkTiles) * per + Math.floor(ty / chunkTiles)
            );
          }
        }
      }
      for (const k of dirty) bakeChunk(Math.floor(k / per), k % per);
      return dirty.size > 0;
    },
    destroy() {
      for (const s of chunks) s?.texture.destroy(true);
      chunks.length = 0;
      view.destroy({ children: true });
    },
  };
}
