import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bindCameraControls, type CameraControls } from './camera-controls';
import { Viewport } from './viewport';

const view = { width: 800, height: 600 };
/** The view starts 160 px into the element, like a map beside a side panel. */
const VIEW_LEFT = 160;

const pointer = (
  type: string,
  init: Partial<PointerEventInit> & { clientX: number; clientY: number }
) => new PointerEvent(type, { bubbles: true, ...init });

describe('bindCameraControls', () => {
  let el: HTMLElement;
  let keys: EventTarget;
  let v: Viewport;
  let controls: CameraControls;
  let enabled: boolean;
  let edgeAllowed: boolean;

  beforeEach(() => {
    el = document.createElement('div');
    keys = new EventTarget();
    v = new Viewport({
      worldWidth: 5120,
      worldHeight: 5120,
      viewSize: () => view,
    });
    v.restore({ x: -1000, y: -1000, scale: 1 });
    enabled = true;
    edgeAllowed = true;
    controls = bindCameraControls(v, {
      element: el,
      keyTarget: keys as Window,
      toView: (x, y) => ({ x: x - VIEW_LEFT, y }),
      inView: (p) =>
        p.x >= 0 && p.y >= 0 && p.x < view.width && p.y < view.height,
      viewSize: () => view,
      scrollSpeed: () => 100,
      enabled: () => enabled,
      canEdgeScroll: () => edgeAllowed,
    });
  });
  afterEach(() => controls.destroy());

  it('scrolls with the arrow keys while they are held', () => {
    keys.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    controls.update(1000);
    expect(v.x).toBe(-900);
    keys.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft' }));
    controls.update(1000);
    expect(v.x).toBe(-900);
  });

  it('zooms about the view centre with + and -', () => {
    const centre = v.toWorld({ x: 400, y: 300 });
    keys.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
    expect(v.scale).toBeCloseTo(1.15);
    expect(v.toWorld({ x: 400, y: 300 }).x).toBeCloseTo(centre.x);
    keys.dispatchEvent(new KeyboardEvent('keydown', { key: '-' }));
    expect(v.scale).toBeCloseTo(1);
  });

  it('does nothing while disabled, and forgets held keys on reset', () => {
    enabled = false;
    keys.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
    keys.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' }));
    controls.update(1000);
    expect(v.state()).toEqual({ x: -1000, y: -1000, scale: 1 });
    enabled = true;
    controls.reset();
    controls.update(1000);
    expect(v.y).toBe(-1000);
  });

  it('zooms with the wheel at the mouse, and ignores the wheel outside the view', () => {
    const wheel = (clientX: number, deltaY: number, ctrlKey = false) => {
      const e = new WheelEvent('wheel', {
        clientX,
        clientY: 300,
        deltaY,
        ctrlKey,
        cancelable: true,
      });
      el.dispatchEvent(e);
      return e;
    };
    expect(wheel(VIEW_LEFT + 400, -100).defaultPrevented).toBe(true);
    expect(v.scale).toBeCloseTo(1.15);
    wheel(VIEW_LEFT + 400, 100);
    expect(v.scale).toBeCloseTo(1);
    // A trackpad pinch: ctrl+wheel with a small delta.
    wheel(VIEW_LEFT + 400, -10, true);
    expect(v.scale).toBeCloseTo(Math.exp(0.15));
    const before = v.scale;
    expect(wheel(VIEW_LEFT - 10, -100).defaultPrevented).toBe(true);
    expect(v.scale).toBe(before);
  });

  it('does not scroll with ctrl + arrows, which are game hotkeys', () => {
    keys.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', ctrlKey: true })
    );
    controls.update(1000);
    expect(v.x).toBe(-1000);
  });

  it('scrolls the view with the mouse while alt is held', () => {
    const move = (x: number, altKey: boolean) =>
      el.dispatchEvent(
        pointer('pointermove', {
          pointerType: 'mouse',
          clientX: VIEW_LEFT + x,
          clientY: 300,
          altKey,
        })
      );
    move(300, false);
    move(340, false);
    expect(v.x).toBe(-1000);
    move(400, true);
    expect(v.x).toBe(-1000 + 60);
    move(380, true);
    expect(v.x).toBe(-1000 + 40);
    move(300, false);
    expect(v.x).toBe(-1000 + 40);
  });

  it('scrolls when the mouse rests near a view edge, unless something owns the mouse', () => {
    el.dispatchEvent(
      pointer('pointermove', {
        pointerType: 'mouse',
        clientX: VIEW_LEFT + 2,
        clientY: 300,
      })
    );
    controls.update(1000);
    expect(v.x).toBeGreaterThan(-1000 + 90);
    const x = v.x;
    edgeAllowed = false;
    controls.update(1000);
    expect(v.x).toBe(x);
    edgeAllowed = true;
    el.dispatchEvent(new PointerEvent('pointerleave'));
    controls.update(1000);
    expect(v.x).toBe(x);
  });

  it('does not edge-scroll while the mouse is outside the view', () => {
    el.dispatchEvent(
      pointer('pointermove', {
        pointerType: 'mouse',
        clientX: VIEW_LEFT - 20,
        clientY: 300,
      })
    );
    controls.update(1000);
    expect(v.x).toBe(-1000);
  });

  describe('with fingers', () => {
    const touch = (type: string, id: number, x: number, y = 300) =>
      el.dispatchEvent(
        pointer(type, {
          pointerType: 'touch',
          pointerId: id,
          clientX: VIEW_LEFT + x,
          clientY: y,
        })
      );

    it('pinches with two', () => {
      touch('pointerdown', 1, 300);
      expect(controls.isPinching()).toBe(false);
      touch('pointerdown', 2, 500);
      expect(controls.isPinching()).toBe(true);
      const held = v.toWorld({ x: 300, y: 300 });
      touch('pointermove', 2, 700);
      expect(v.scale).toBeCloseTo(2);
      // The map stays under the finger that did not move.
      expect(v.toWorld({ x: 300, y: 300 }).x).toBeCloseTo(held.x);
      touch('pointerup', 2, 700);
      expect(controls.isPinching()).toBe(false);
    });

    it('pans with two that move together, and not with one', () => {
      touch('pointerdown', 1, 300);
      touch('pointermove', 1, 340);
      expect(v.state()).toEqual({ x: -1000, y: -1000, scale: 1 });
      touch('pointerdown', 2, 540);
      touch('pointermove', 1, 390, 280);
      touch('pointermove', 2, 590, 280);
      expect(v.scale).toBeCloseTo(1);
      expect(v.x).toBeCloseTo(-950);
      expect(v.y).toBeCloseTo(-1020);
    });

    it('keeps the view still when a third finger comes and the first goes', () => {
      touch('pointerdown', 1, 100);
      touch('pointerdown', 2, 300);
      touch('pointerdown', 3, 700);
      touch('pointerup', 1, 100);
      expect(controls.isPinching()).toBe(true);
      touch('pointermove', 3, 700);
      expect(v.state()).toEqual({ x: -1000, y: -1000, scale: 1 });
    });

    it('does not count a finger that went down outside the view', () => {
      touch('pointerdown', 1, -50);
      touch('pointerdown', 2, 300);
      expect(controls.isPinching()).toBe(false);
      touch('pointermove', 1, 50);
      expect(v.scale).toBe(1);
    });

    it('survives two fingers on the same spot', () => {
      touch('pointerdown', 1, 300);
      touch('pointerdown', 2, 300);
      touch('pointermove', 2, 302);
      expect(v.scale).toBeCloseTo(2);
    });

    it('leaves the zoom to the fingers when Safari reports a gesture too', () => {
      touch('pointerdown', 1, 300);
      touch('pointerdown', 2, 500);
      const change = () => {
        const e = new Event('gesturechange', { cancelable: true });
        el.dispatchEvent(Object.assign(e, { scale: 3 }));
        return e;
      };
      el.dispatchEvent(new Event('gesturestart', { cancelable: true }));
      expect(change().defaultPrevented).toBe(true);
      expect(v.scale).toBe(1);
      // With no finger down it is a trackpad.
      touch('pointerup', 1, 300);
      touch('pointerup', 2, 500);
      change();
      expect(v.scale).toBe(3);
    });

    it('forgets them on reset', () => {
      touch('pointerdown', 1, 300);
      touch('pointerdown', 2, 500);
      controls.reset();
      expect(controls.isPinching()).toBe(false);
      touch('pointermove', 2, 700);
      expect(v.scale).toBe(1);
    });

    it('stops the edge scrolling of a mouse left at the edge', () => {
      el.dispatchEvent(
        pointer('pointermove', {
          pointerType: 'mouse',
          clientX: VIEW_LEFT + 1,
          clientY: 300,
        })
      );
      touch('pointerdown', 1, 1);
      controls.update(1000);
      expect(v.x).toBe(-1000);
    });
  });

  it('stops listening once destroyed', () => {
    controls.destroy();
    keys.dispatchEvent(new KeyboardEvent('keydown', { key: '+' }));
    expect(v.scale).toBe(1);
  });
});
