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

/** The fog drawn over a map: one texture pixel per tile, smoothed when scaled up. */
export interface FogLayer {
  readonly view: Sprite;
  /** The fog texture (one pixel per tile), e.g. for a minimap. */
  readonly texture: Texture;
  /** Redraws the texture if the fog changed since the last call. */
  update(): void;
  destroy(): void;
}

export function createFogLayer(fog: FogGrid, tilePx: number): FogLayer {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = fog.size;
  const ctx = canvas.getContext('2d');
  const image = ctx?.createImageData(fog.size, fog.size);
  const texture = Texture.from(canvas, true);
  texture.source.scaleMode = 'linear';
  const view = new Sprite(texture);
  view.scale.set(tilePx);
  return {
    view,
    texture,
    update() {
      if (!fog.dirty) return;
      fog.dirty = false;
      if (!ctx || !image) return;
      fogPixels(fog, image.data);
      ctx.putImageData(image, 0, 0);
      texture.source.update();
    },
    destroy() {
      view.destroy();
      texture.destroy(true);
    },
  };
}
