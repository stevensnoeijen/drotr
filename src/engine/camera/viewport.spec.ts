import { describe, expect, it } from 'vitest';

import { edgeScroll, fractionToWorld, Viewport } from './viewport';

const view = { width: 800, height: 600 };
const make = () =>
  new Viewport({ worldWidth: 5120, worldHeight: 5120, viewSize: () => view });

describe('fractionToWorld', () => {
  it('scales a fraction of the map to a world point', () => {
    expect(fractionToWorld(0.25, 0.5, 5120, 2560)).toEqual({
      x: 1280,
      y: 1280,
    });
    expect(make().worldFromFraction(1, 0)).toEqual({ x: 5120, y: 0 });
  });
});

describe('Viewport.keepCentred', () => {
  const sized = (size: { width: number; height: number }) =>
    new Viewport({
      worldWidth: 5120,
      worldHeight: 5120,
      viewSize: () => size,
    });

  it('re-centres when the view resizes before the camera moved', () => {
    const size = { width: 400, height: 300 };
    const v = sized(size);
    v.startOn({ x: 2560, y: 2560 });
    size.width = 800;
    size.height = 600;
    v.keepCentred();
    expect(v.toView({ x: 2560, y: 2560 })).toEqual({ x: 400, y: 300 });
  });

  it('stops following once the camera was panned', () => {
    const size = { width: 400, height: 300 };
    const v = sized(size);
    v.startOn({ x: 2560, y: 2560 });
    v.panBy(-10, 0);
    const after = v.state();
    size.width = 800;
    v.keepCentred();
    expect(v.state()).toEqual(after);
  });
});

describe('Viewport', () => {
  it('maps view pixels to world pixels and back', () => {
    const v = make();
    v.restore({ x: -100, y: -50, scale: 2 });
    expect(v.toWorld({ x: 0, y: 0 })).toEqual({ x: 50, y: 25 });
    expect(v.toView({ x: 50, y: 25 })).toEqual({ x: 0, y: 0 });
  });

  it('never shows anything past the world edges', () => {
    const v = make();
    v.panBy(500, 500);
    expect(v.state()).toMatchObject({ x: 0, y: 0 });
    v.panBy(-100000, -100000);
    expect(v.x).toBe(800 - 5120);
    expect(v.y).toBe(600 - 5120);
  });

  it('keeps a world smaller than the view at the top-left', () => {
    const v = new Viewport({
      worldWidth: 100,
      worldHeight: 100,
      viewSize: () => view,
    });
    v.panBy(-50, -50);
    expect(v.state()).toMatchObject({ x: 0, y: 0 });
  });

  it('zooms about a point, keeping the world point under it', () => {
    const v = make();
    v.restore({ x: -1000, y: -1000, scale: 1 });
    const p = { x: 300, y: 200 };
    const before = v.toWorld(p);
    v.zoomAt(p, 2);
    expect(v.scale).toBe(2);
    expect(v.toWorld(p).x).toBeCloseTo(before.x);
    expect(v.toWorld(p).y).toBeCloseTo(before.y);
  });

  it('limits the zoom', () => {
    const v = make();
    v.zoomAt({ x: 0, y: 0 }, 100);
    expect(v.scale).toBe(3);
    v.zoomAt({ x: 0, y: 0 }, 0.01);
    expect(v.scale).toBe(0.35);
  });

  it('centres on a world point or a fraction of the world', () => {
    const v = make();
    v.centreOn({ x: 2560, y: 2560 });
    expect(v.toWorld({ x: 400, y: 300 })).toEqual({ x: 2560, y: 2560 });
    v.centreOnFraction(0.25, 0.5);
    expect(v.toWorld({ x: 400, y: 300 })).toEqual({ x: 1280, y: 2560 });
  });

  it('reports the visible world rectangle', () => {
    const v = make();
    v.restore({ x: -200, y: -100, scale: 2 });
    expect(v.visibleWorld()).toEqual({
      x: 100,
      y: 50,
      width: 400,
      height: 300,
    });
  });

  it('copies itself onto a container', () => {
    const v = make();
    v.restore({ x: -10, y: -20, scale: 1.5 });
    const calls: unknown[] = [];
    v.apply({
      position: { set: (x, y) => calls.push(['pos', x, y]) },
      scale: { set: (s) => calls.push(['scale', s]) },
    });
    expect(calls).toEqual([
      ['pos', -10, -20],
      ['scale', 1.5],
    ]);
  });
});

describe('edgeScroll', () => {
  it('scrolls faster nearer the edge and not at all outside the band', () => {
    expect(edgeScroll(48, 48, 100)).toBe(0);
    expect(edgeScroll(100, 48, 100)).toBe(0);
    expect(edgeScroll(0, 48, 100)).toBe(100);
    expect(edgeScroll(24, 48, 100)).toBeCloseTo(67.5);
    expect(edgeScroll(47.9, 48, 100)).toBeGreaterThan(35);
  });
});
