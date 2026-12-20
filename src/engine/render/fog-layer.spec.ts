import { Texture, type Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

import { Fog, FogGrid } from '../grid/fog';
import { createFogLayer, createFogTexture, fogPixels } from './fog-layer';

/** A fake bake that records what it drew: per call, each sprite's position and size. */
function fakeBake() {
  const baked: Texture[] = [];
  const drawn: number[][][] = [];
  const bake = vi.fn((content: Container, _w: number, _h: number) => {
    drawn.push(content.children.map((c) => [c.x, c.y, c.width, c.height]));
    const t = new Texture({ frame: undefined });
    baked.push(t);
    return t;
  });
  return { bake, baked, drawn };
}

/** A 32x32 fog in sight, so 4 chunks of 16, with a piece on every unexplored tile. */
function setup(fog = new FogGrid(32, Fog.Seen)) {
  const b = fakeBake();
  const pieces = vi.fn((x: number, y: number) =>
    fog.at(x, y) === Fog.Unexplored ? [Texture.WHITE] : []
  );
  const layer = createFogLayer(fog, {
    tilePx: 40,
    chunkTiles: 16,
    bake: b.bake,
    pieces,
  });
  return { ...b, fog, layer, pieces };
}

describe('createFogLayer', () => {
  it('bakes only the chunks with pieces, each piece stretched over its tile', () => {
    const fog = new FogGrid(32, Fog.Seen);
    fog.cells[2 * 32 + 3] = Fog.Unexplored; // tile (2, 3)
    const { bake, drawn, layer, pieces } = setup(fog);
    expect(pieces).toHaveBeenCalledTimes(32 * 32);
    expect(bake).toHaveBeenCalledTimes(1);
    expect(bake.mock.calls[0].slice(1)).toEqual([640, 640]);
    expect(drawn[0]).toEqual([[80, 120, 40, 40]]);
    expect(layer.view.children).toHaveLength(1);
    expect(layer.view.children[0].position).toMatchObject({ x: 0, y: 0 });
  });

  it('bakes nothing again while the fog keeps its version or its tiles', () => {
    const { bake, fog, layer } = setup();
    expect(layer.update()).toBe(false);
    // A tick: what is in sight fades and is seen again.
    fog.fadeSight();
    fog.reveal(16, 16, 40);
    expect(layer.update()).toBe(false);
    expect(bake).not.toHaveBeenCalled();
  });

  it('bakes again only the chunks of a changed tile and its neighbours, across chunk edges', () => {
    const { bake, baked, fog, layer } = setup();
    fog.cells[16 * 32 + 20] = Fog.Unexplored; // tile (16, 20): chunk (1, 1)
    fog.version++;
    expect(layer.update()).toBe(true);
    // Chunks (1, 1) and its neighbour (0, 1) are dirty; (0, 1) has no piece.
    expect(bake).toHaveBeenCalledTimes(1);
    expect(layer.view.children.map((c) => [c.x, c.y])).toEqual([[640, 640]]);
    const first = baked[0];

    fog.cells[15 * 32 + 15] = Fog.Unexplored; // tile (15, 15): chunk (0, 0)
    fog.version++;
    layer.update();
    // (0, 0), and its neighbours (1, 0), (0, 1) and (1, 1): the two with
    // pieces are baked, (1, 1) into a new texture for the same sprite.
    expect(bake).toHaveBeenCalledTimes(3);
    expect(first.destroyed).toBe(true);
    expect(layer.view.children).toHaveLength(2);
  });

  it('drops a chunk that has no pieces left', () => {
    const fog = new FogGrid(32, Fog.Seen);
    fog.cells[0] = Fog.Unexplored;
    const { baked, layer } = setup(fog);
    const sprite = layer.view.children[0];
    fog.reveal(0, 0, 0);
    expect(layer.update()).toBe(true);
    expect(baked[0].destroyed).toBe(true);
    expect(sprite.destroyed).toBe(true);
    expect(layer.view.children).toHaveLength(0);
  });

  it('frees every chunk texture on destroy, but not the pieces', () => {
    const { baked, layer } = setup(new FogGrid(32, Fog.Unexplored));
    expect(baked).toHaveLength(4);
    layer.destroy();
    expect(layer.view.destroyed).toBe(true);
    expect(baked.every((t) => t.destroyed)).toBe(true);
    expect(Texture.WHITE.destroyed).toBe(false);
  });
});

describe('minimap fog', () => {
  it('paints unexplored tiles opaque black, known land half and land in sight clear', () => {
    const fog = new FogGrid(2, 2);
    fog.cells[1 * 2 + 0] = 0; // tile (1, 0) seen
    fog.cells[0 * 2 + 1] = 1; // tile (0, 1) known
    const px = new Uint8ClampedArray(16).fill(9);
    fogPixels(fog, px);
    // Row-major pixels: (0,0) (1,0) (0,1) (1,1).
    expect([px[3], px[7], px[11], px[15]]).toEqual([255, 0, 128, 255]);
    expect(px.filter((_, i) => i % 4 !== 3).every((c) => c === 0)).toBe(true);
  });

  it('redraws only when the fog changed, and frees its texture', () => {
    const put = vi.fn();
    const ctx = {
      createImageData: (w: number, h: number) => ({
        data: new Uint8ClampedArray(w * h * 4),
      }),
      putImageData: put,
    };
    const spy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(
        (() => ctx) as unknown as HTMLCanvasElement['getContext']
      );
    const fog = new FogGrid(4, 2);
    const texture = createFogTexture(fog);
    spy.mockRestore();
    expect(texture.texture.source.scaleMode).toBe('nearest');
    texture.update();
    texture.update();
    expect(put).toHaveBeenCalledTimes(1);
    fog.reveal(1, 1, 0);
    texture.update();
    expect(put).toHaveBeenCalledTimes(2);
    texture.destroy();
    expect(texture.texture.destroyed).toBe(true);
  });
});
