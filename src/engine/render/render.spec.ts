import { Graphics, Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

import { FogGrid } from '../grid/fog';
import { Anim } from '../units/entity';
import { createFogLayer, fogPixels } from './fog-layer';
import { createPings, drawUnitMarkers, shotPosition } from './overlays';
import {
  createSpriteAnimator,
  frameSource,
  type AnimatedUnit,
  type UnitSheet,
} from './sprite-animator';
import { createSpritePool } from './sprite-pool';
import { createTileLayer } from './tile-layer';
import { createTileOverlay } from './tile-overlay';

describe('createTileLayer', () => {
  it('bakes the grid into chunks, clipped at the edges, and frees them on destroy', () => {
    const baked: Texture[] = [];
    const bake = vi.fn((_c, w: number, h: number) => {
      const t = new Texture({ frame: undefined });
      Object.assign(t, { label: `${w}x${h}` });
      baked.push(t);
      return t;
    });
    const texture = vi.fn(() => Texture.WHITE);
    const layer = createTileLayer({
      columns: 20,
      rows: 10,
      tilePx: 40,
      chunkTiles: 16,
      texture,
      bake,
    });
    expect(texture).toHaveBeenCalledTimes(200);
    expect(bake.mock.calls.map((c) => [c[1], c[2]])).toEqual([
      [640, 400],
      [160, 400],
    ]);
    expect(layer.view.children.map((s) => s.position.x)).toEqual([0, 640]);
    layer.destroy();
    expect(layer.view.destroyed).toBe(true);
    expect(baked.every((t) => t.destroyed)).toBe(true);
    expect(Texture.WHITE.destroyed).toBe(false);
  });
});

describe('createTileOverlay', () => {
  it('replaces its tiles and destroys the old sprites', () => {
    const overlay = createTileOverlay(40);
    overlay.set([{ x: 2, y: 3, texture: Texture.WHITE }]);
    const first = overlay.view.children[0];
    expect(first.position).toMatchObject({ x: 80, y: 120 });
    overlay.set([]);
    expect(first.destroyed).toBe(true);
    expect(overlay.view.children).toHaveLength(0);
    overlay.destroy();
    expect(overlay.view.destroyed).toBe(true);
  });
});

describe('FogGrid', () => {
  it('reveals a disc of tiles for good and reports changes', () => {
    const fog = new FogGrid(16, 2);
    const v = fog.version;
    expect(fog.reveal(5, 5, 2)).toBe(true);
    expect(fog.version).toBe(v + 1);
    expect(fog.at(5, 7)).toBe(0);
    expect(fog.at(7, 7)).toBe(2); // outside the disc
    expect(fog.reveal(5, 5, 2)).toBe(false);
    expect(fog.version).toBe(v + 1);
  });

  it('reveals near the edge without wrapping', () => {
    const fog = new FogGrid(8, 1);
    fog.reveal(0, 0, 2);
    expect(fog.at(0, 0)).toBe(0);
    expect(fog.cells[7 * 8 + 7]).toBe(1);
    expect(fog.cells.filter((c) => c === 0)).toHaveLength(6);
  });

  it('reads tiles outside the grid as the nearest edge tile, and by pixel', () => {
    const fog = new FogGrid(4, 2);
    fog.reveal(3, 0, 0);
    expect(fog.at(9, -3)).toBe(0);
    expect(fog.atPixel(150, 10, 40)).toBe(0);
    expect(fog.atPixel(10, 10, 40)).toBe(2);
  });

  it('round-trips through the save encoding, which matches plain btoa of the bytes', () => {
    const fog = new FogGrid(128, 2);
    fog.reveal(60, 70, 6);
    const s = fog.encode();
    expect(s).toBe(btoa(String.fromCharCode(...fog.cells)));
    const back = new FogGrid(128, 2);
    back.load(s);
    expect(back.cells).toEqual(fog.cells);
  });
});

describe('fog layer', () => {
  it('paints unexplored tiles opaque black and the rest clear', () => {
    const fog = new FogGrid(2, 2);
    fog.cells[1 * 2 + 0] = 0; // tile (1, 0) seen
    fog.cells[0 * 2 + 1] = 1; // tile (0, 1) known
    const px = new Uint8ClampedArray(16).fill(9);
    fogPixels(fog, px);
    // Row-major pixels: (0,0) (1,0) (0,1) (1,1).
    expect([px[3], px[7], px[11], px[15]]).toEqual([255, 0, 0, 255]);
    expect(px[0] + px[1] + px[2]).toBe(0);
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
    const layer = createFogLayer(fog, 40);
    spy.mockRestore();
    expect(layer.view.scale.x).toBe(40);
    layer.update();
    layer.update();
    expect(put).toHaveBeenCalledTimes(1);
    fog.reveal(1, 1, 0);
    layer.update();
    expect(put).toHaveBeenCalledTimes(2);
    layer.destroy();
    expect(layer.view.destroyed).toBe(true);
    expect(layer.texture.destroyed).toBe(true);
  });
});

const sheet: UnitSheet = {
  size: 32,
  states: [
    {
      frames: 8,
      base: [
        [0, 0],
        [0, 256],
      ],
    },
    { frames: 0, base: [[256, 0]] },
    { frames: 4, base: [[512, 0]] },
  ],
};

describe('frameSource', () => {
  it('picks the frame column and facing row of the team’s grid', () => {
    expect(frameSource(sheet, Anim.Walk, 1, 2, 3, 1000)).toEqual({
      rect: { x: 64, y: 256 + 96, w: 32, h: 32 },
      tinted: false,
    });
  });

  it('falls back to the first state for an animation without frames', () => {
    expect(frameSource(sheet, Anim.Attack, 0, 0, 0, 1000).rect.x).toBe(0);
  });

  it('borrows team 0’s rows, tinted, when the team’s rows are past the atlas end', () => {
    const r = frameSource(sheet, Anim.Walk, 1, 0, 0, 300);
    expect(r.rect.y).toBe(0);
    expect(r.tinted).toBe(true);
    // A state with only team 0's grid serves every team as it is.
    expect(frameSource(sheet, Anim.Die, 1, 0, 0, 300)).toMatchObject({
      rect: { x: 512, y: 0 },
      tinted: false,
    });
  });

  it('draws a one-row state from that row whatever way the unit faces', () => {
    const oneRow: UnitSheet = {
      size: 32,
      states: [
        sheet.states[0],
        {
          frames: 8,
          rows: 1,
          base: [
            [0, 512],
            [0, 544],
          ],
        },
      ],
    };
    for (const facing of [0, 3, 7]) {
      expect(frameSource(oneRow, Anim.Attack, 1, 4, facing, 576)).toEqual({
        rect: { x: 128, y: 544, w: 32, h: 32 },
        tinted: false,
      });
    }
  });
});

const unit = (type: number, side: 0 | 1, x: number, y: number) =>
  ({
    position: { x, y },
    unit: {
      type,
      side,
      dir: 0,
      frame: 0,
      anim: Anim.Walk,
      animTime: 0,
      moving: false,
    },
  }) as AnimatedUnit;

describe('createSpriteAnimator', () => {
  const make = () =>
    createSpriteAnimator({
      sheet: (t) => (t === 9 ? undefined : sheet),
      texture: () => Texture.WHITE,
      atlasHeight: 300,
    });

  it('keeps one sprite per unit, centred and sorted by height, corpses at the bottom', () => {
    const anim = make();
    const a = unit(0, 0, 100, 50);
    const b = { ...unit(0, 1, 40, 80), dying: 0.2 };
    anim.sync([a, b]);
    anim.sync([a, b]);
    expect(anim.count).toBe(2);
    const [sa, sb] = anim.view.children as import('pixi.js').Sprite[];
    expect(sa.position).toMatchObject({ x: 84, y: 34 });
    expect(sa.zIndex).toBe(50);
    expect(sb.zIndex).toBe(-1);
    expect(sb.tint).toBe(0xff8080);
    expect(sa.tint).toBe(0xffffff);
  });

  it('centres a sprite where `centre` says, sorting it still by its position', () => {
    const anim = createSpriteAnimator({
      sheet: () => sheet,
      texture: () => Texture.WHITE,
      atlasHeight: 300,
      centre: (e) => ({ x: e.position.x + 10, y: e.position.y + 10 }),
    });
    anim.sync([unit(0, 0, 100, 50)]);
    const [s] = anim.view.children as import('pixi.js').Sprite[];
    expect(s.position).toMatchObject({ x: 94, y: 44 });
    expect(s.zIndex).toBe(50);
  });

  it('hides units without dropping their sprites, and skips types without a sheet', () => {
    const anim = make();
    const a = unit(0, 1, 0, 0);
    anim.sync([a, unit(9, 0, 0, 0)], () => false);
    expect(anim.count).toBe(1);
    expect(anim.view.children[0].visible).toBe(false);
  });

  it('draws a decoration on the sprite, follows it, and destroys it with the unit', () => {
    const anim = createSpriteAnimator({
      sheet: () => sheet,
      texture: () => Texture.WHITE,
      atlasHeight: 300,
      decoration: (e) =>
        e.unit.type === 0
          ? { rect: { x: 0, y: 0, w: 2, h: 2 }, dx: 20, dy: 3 }
          : undefined,
    });
    const a = unit(0, 0, 100, 50);
    const plain = unit(1, 0, 10, 10);
    anim.sync([a, plain]);
    expect(anim.count).toBe(3);
    const [sa, flag] = anim.view.children as import('pixi.js').Sprite[];
    expect(flag.position).toMatchObject({ x: sa.x + 20, y: sa.y + 3 });
    expect(flag.zIndex).toBeGreaterThan(sa.zIndex);
    a.position.x = 120;
    anim.sync([a, plain], () => false);
    expect(flag.x).toBe(120 - 16 + 20);
    expect(flag.visible).toBe(false);
    anim.sync([plain]);
    expect(flag.destroyed).toBe(true);
    expect(anim.view.children).toHaveLength(1);
    expect(anim.count).toBe(1);
  });

  it('destroys the sprites of units it is no longer given, so none are orphaned', () => {
    const anim = make();
    const a = unit(0, 0, 0, 0);
    const b = unit(0, 0, 50, 0);
    anim.sync([a, b]);
    const sb = anim.view.children[1];
    anim.sync([a]);
    expect(sb.destroyed).toBe(true);
    expect(anim.view.children).toHaveLength(1);
    anim.remove(a);
    expect(anim.count).toBe(0);
    expect(anim.view.children).toHaveLength(0);
    anim.sync([a]);
    anim.destroy();
    expect(anim.count).toBe(0);
    expect(anim.view.destroyed).toBe(true);
  });
});

describe('createSpritePool', () => {
  it('reuses its sprites each frame, hides the unused and frees them all', () => {
    const pool = createSpritePool();
    pool.begin();
    pool.draw(Texture.WHITE, 10.4, 20);
    pool.draw(Texture.WHITE, 30, 40);
    pool.end();
    expect(pool.size).toBe(2);
    const [a, b] = pool.view.children;
    expect(a.position).toMatchObject({ x: 10, y: 20 });
    expect(b.visible).toBe(true);
    pool.begin();
    pool.draw(Texture.WHITE, 50, 60);
    pool.end();
    expect(pool.size).toBe(2);
    expect(pool.drawn).toBe(1);
    expect(a.position).toMatchObject({ x: 50, y: 60 });
    expect(b.visible).toBe(false);
    pool.destroy();
    expect(pool.size).toBe(0);
    expect(pool.view.destroyed).toBe(true);
    expect(a.destroyed).toBe(true);
  });
});

describe('overlays', () => {
  it('arcs a shot above its straight line, peaking mid-flight', () => {
    const s = { from: { x: 0, y: 100 }, to: { x: 100, y: 100 }, duration: 1 };
    expect(shotPosition({ ...s, t: 0 }, 18)).toEqual({ x: 0, y: 100 });
    expect(shotPosition({ ...s, t: 0.5 }, 18)).toEqual({ x: 50, y: 82 });
    expect(shotPosition({ ...s, t: 1 }, 18).y).toBeCloseTo(100);
    expect(shotPosition({ ...s, t: 5 }, 18).x).toBe(100);
  });

  it('draws markers into a graphics object', () => {
    const g = new Graphics();
    drawUnitMarkers(g, [
      {
        x: 100,
        y: 100,
        barWidth: 16,
        barRise: 14,
        health: 0.5,
        barColor: 0x30c040,
        ring: { rx: 10, ry: 5, dy: 6, color: 0x40ff40 },
        lights: { left: 0x4080ff, right: 0xffffff },
      },
    ]);
    const b = g.bounds;
    expect(b.minX).toBeLessThanOrEqual(90);
    expect(b.maxX).toBeGreaterThanOrEqual(110);
    expect(b.minY).toBeLessThan(86 - 4 + 1);
    expect(b.maxY).toBeGreaterThanOrEqual(111);
    g.destroy();
  });

  it('fades pings out after their lifetime', () => {
    const pings = createPings(0.5);
    const g = new Graphics();
    pings.add(10, 10, 8, 0x30ff30);
    pings.draw(g, 0.1);
    expect(pings.count).toBe(1);
    expect(g.bounds.maxX).toBeGreaterThan(17);
    g.clear();
    pings.draw(g, 0.5);
    expect(pings.count).toBe(0);
    g.destroy();
  });
});
