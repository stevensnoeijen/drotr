import type { Point } from '../grid/pathfinding';
import { edgeScroll, type Viewport } from './viewport';

export interface CameraControlsOptions {
  /** Element whose pointer events pan, edge-scroll and pinch (the canvas). */
  element: HTMLElement;
  /** Element that takes wheel and Safari gesture events (usually the canvas's host). */
  wheelTarget?: HTMLElement;
  /** Where keyboard events come from. */
  keyTarget?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  /** A client position in view pixels (relative to the viewport's area). */
  toView: (clientX: number, clientY: number) => Point;
  /** Whether a view pixel lies inside the viewport's area. */
  inView: (p: Point) => boolean;
  /** View size, for keyboard zoom about the centre and the edge bands. */
  viewSize: () => { width: number; height: number };
  /** Scrolling speed in view pixels per second. */
  scrollSpeed: () => number;
  /** Width of the edge-scroll band in view pixels. */
  edge?: number;
  /** Zoom factor per wheel notch or +/- key press. */
  zoomStep?: number;
  /** False while the game is paused: nothing moves the camera. */
  enabled?: () => boolean;
  /** False while something else owns the mouse (e.g. a selection drag): no edge scrolling. */
  canEdgeScroll?: () => boolean;
}

export interface CameraControls {
  /** Arrow-key and edge scrolling for one frame of `deltaMs` milliseconds. */
  update(deltaMs: number): void;
  /** Whether two fingers are pinching right now. */
  isPinching(): boolean;
  /** Forgets held keys, fingers and the mouse position (e.g. when the game pauses). */
  reset(): void;
  destroy(): void;
}

/**
 * Binds the usual RTS camera inputs to a viewport: arrow keys, the screen
 * edges and ALT + mouse movement scroll, the wheel and +/- zoom, and pinching
 * zooms on trackpads (ctrl+wheel) and in Safari (gesture events). On touch
 * screens two fingers pan and pinch: the map stays under them.
 */
export function bindCameraControls(
  viewport: Viewport,
  opts: CameraControlsOptions
): CameraControls {
  const {
    element,
    wheelTarget = element,
    keyTarget = window,
    edge = 48,
    zoomStep = 1.15,
  } = opts;
  const enabled = opts.enabled ?? (() => true);
  const canEdgeScroll = opts.canEdgeScroll ?? (() => true);
  const local = (e: { clientX: number; clientY: number }) =>
    opts.toView(e.clientX, e.clientY);
  const centre = () => {
    const { width, height } = opts.viewSize();
    return { x: width / 2, y: height / 2 };
  };

  const keys = new Set<string>();
  let mouse: Point | null = null;
  /** The fingers that went down in the view; one on a side panel is not part of a pinch. */
  const touches = new Map<number, Point>();
  /** Where the first two fingers were last: how far apart, and the point between them. */
  let pinch: { d: number; mid: Point } | null = null;
  const spread = () => {
    const [a, b] = [...touches.values()];
    // Never 0, which nothing can be scaled by.
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: mid(a, b) };
  };
  /** Measures afresh when a finger comes or goes, so the view does not jump to the new pair. */
  const startPinch = () => {
    pinch = touches.size >= 2 ? spread() : null;
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    // A mouse left at the edge does not scroll under the fingers.
    mouse = null;
    const p = local(e);
    if (!opts.inView(p)) return;
    touches.set(e.pointerId, p);
    startPinch();
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    const before = mouse;
    mouse = e.pointerType === 'mouse' && opts.inView(p) ? p : null;
    // ALT + mouse: the view follows the mouse, as in the original.
    if (e.altKey && before && mouse && enabled()) {
      viewport.panBy(mouse.x - before.x, mouse.y - before.y);
    }
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, p);
    if (pinch) {
      const now = spread();
      viewport.panBy(now.mid.x - pinch.mid.x, now.mid.y - pinch.mid.y);
      viewport.zoomAt(now.mid, (viewport.scale * now.d) / pinch.d);
      pinch = now;
    }
  };
  const onUp = (e: PointerEvent) => {
    if (touches.delete(e.pointerId)) startPinch();
  };
  const onLeave = () => {
    mouse = null;
  };
  /** Mouse wheel steps; trackpad pinch arrives as ctrl+wheel with small deltas (Chrome, Edge, Firefox). */
  const onWheel = (e: WheelEvent) => {
    // Always swallowed, so ctrl+wheel never zooms the page instead.
    e.preventDefault();
    const p = local(e);
    if (!opts.inView(p)) return;
    const dy =
      e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    viewport.zoomAt(
      p,
      viewport.scale *
        (e.ctrlKey || e.metaKey
          ? Math.exp(-dy * 0.015)
          : dy < 0
            ? zoomStep
            : 1 / zoomStep)
    );
  };
  /** Safari/WebKit report trackpad pinch as gesture events instead, and two fingers as those too. */
  let gestureStart = 1;
  const onGestureStart = (e: Event) => {
    e.preventDefault();
    gestureStart = viewport.scale;
  };
  const onGestureChange = (e: Event) => {
    e.preventDefault();
    if (touches.size) return; // the fingers themselves already zoom
    const g = e as Event & {
      scale: number;
      clientX?: number;
      clientY?: number;
    };
    const p =
      g.clientX === undefined || g.clientY === undefined
        ? centre()
        : local({ clientX: g.clientX, clientY: g.clientY });
    viewport.zoomAt(p, gestureStart * g.scale);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    // Ctrl + arrows are game hotkeys, not scrolling.
    if (!e.ctrlKey) keys.add(e.key);
    if (!enabled() || e.ctrlKey || e.metaKey) return;
    if (e.key === '+' || e.key === '=') {
      viewport.zoomAt(centre(), viewport.scale * zoomStep);
    } else if (e.key === '-') {
      viewport.zoomAt(centre(), viewport.scale / zoomStep);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key);
  };

  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onUp);
  element.addEventListener('pointerleave', onLeave);
  wheelTarget.addEventListener('wheel', onWheel, { passive: false });
  wheelTarget.addEventListener('gesturestart', onGestureStart);
  wheelTarget.addEventListener('gesturechange', onGestureChange);
  keyTarget.addEventListener('keydown', onKeyDown as EventListener);
  keyTarget.addEventListener('keyup', onKeyUp as EventListener);

  return {
    update(deltaMs) {
      if (!enabled()) return;
      const pan = opts.scrollSpeed() * (deltaMs / 1000);
      let dx = 0;
      let dy = 0;
      if (keys.has('ArrowLeft')) dx += pan;
      if (keys.has('ArrowRight')) dx -= pan;
      if (keys.has('ArrowUp')) dy += pan;
      if (keys.has('ArrowDown')) dy -= pan;
      if (mouse && canEdgeScroll()) {
        const { width, height } = opts.viewSize();
        dx +=
          edgeScroll(mouse.x, edge, pan) -
          edgeScroll(width - mouse.x, edge, pan);
        dy +=
          edgeScroll(mouse.y, edge, pan) -
          edgeScroll(height - mouse.y, edge, pan);
      }
      viewport.panBy(dx, dy);
    },
    isPinching: () => pinch !== null,
    reset() {
      keys.clear();
      mouse = null;
      touches.clear();
      pinch = null;
    },
    destroy() {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('pointerleave', onLeave);
      wheelTarget.removeEventListener('wheel', onWheel);
      wheelTarget.removeEventListener('gesturestart', onGestureStart);
      wheelTarget.removeEventListener('gesturechange', onGestureChange);
      keyTarget.removeEventListener('keydown', onKeyDown as EventListener);
      keyTarget.removeEventListener('keyup', onKeyUp as EventListener);
    },
  };
}

const mid = (a: Point, b: Point): Point => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
