import { Sprite, Texture } from 'pixi.js';

import { Fog, type FogGrid } from '../grid/fog';

/**
 * Writes the fog as RGBA pixels (one per tile, row-major like ImageData):
 * black and opaque where unexplored, clear elsewhere.
 */
export function fogPixels(fog: FogGrid, out: Uint8ClampedArray): void {
  const n = fog.size;
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      const o = (y * n + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = 0;
      out[o + 3] = fog.cells[x * n + y] === Fog.Unexplored ? 255 : 0;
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

/** A fog texture, smoothed (`linear`) or blocky (`nearest`) when scaled up. */
export function createFogTexture(
  fog: FogGrid,
  scaleMode: 'linear' | 'nearest' = 'linear'
): FogTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = fog.size;
  const ctx = canvas.getContext('2d');
  const image = ctx?.createImageData(fog.size, fog.size);
  const texture = Texture.from(canvas, true);
  texture.source.scaleMode = scaleMode;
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

/** The fog drawn over a map: one texture pixel per tile, smoothed when scaled up. */
export interface FogLayer extends FogTexture {
  readonly view: Sprite;
}

export function createFogLayer(fog: FogGrid, tilePx: number): FogLayer {
  const fogTexture = createFogTexture(fog, 'linear');
  const view = new Sprite(fogTexture.texture);
  view.scale.set(tilePx);
  return {
    view,
    texture: fogTexture.texture,
    update: fogTexture.update,
    destroy() {
      view.destroy();
      fogTexture.destroy();
    },
  };
}
