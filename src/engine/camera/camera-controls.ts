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
  /** How much faster the edges scroll while ALT is held. */
  fastFactor?: number;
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
  /** Forgets held keys and the mouse position (e.g. when the game pauses). */
  reset(): void;
  destroy(): void;
}

/**
 * Binds the usual RTS camera inputs to a viewport: arrow keys and the screen
 * edges scroll, the wheel and +/- zoom, and pinching zooms on touch screens
 * (two pointers), trackpads (ctrl+wheel) and Safari (gesture events).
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
    fastFactor = 3,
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
  /** ALT was held at the last mouse move: the edges scroll fast. */
  let fast = false;
  const touches = new Map<number, Point>();
  let pinch: { d: number; s: number } | null = null;
  const spread = () => {
    const [a, b] = [...touches.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), mid: mid(a, b) };
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    touches.set(e.pointerId, local(e));
    if (touches.size === 2) pinch = { d: spread().d, s: viewport.scale };
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    mouse = e.pointerType === 'mouse' && opts.inView(p) ? p : null;
    fast = e.altKey;
    if (!touches.has(e.pointerId)) return;
    touches.set(e.pointerId, p);
    if (pinch && touches.size === 2) {
      const s = spread();
      viewport.zoomAt(s.mid, (pinch.s * s.d) / pinch.d);
    }
  };
  const onUp = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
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
  /** Safari/WebKit report trackpad pinch as gesture events instead. */
  let gestureStart = 1;
  const onGestureStart = (e: Event) => {
    e.preventDefault();
    gestureStart = viewport.scale;
  };
  const onGestureChange = (e: Event) => {
    e.preventDefault();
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
    fast = e.altKey;
    if (!enabled() || e.ctrlKey || e.metaKey) return;
    if (e.key === '+' || e.key === '=') {
      viewport.zoomAt(centre(), viewport.scale * zoomStep);
    } else if (e.key === '-') {
      viewport.zoomAt(centre(), viewport.scale / zoomStep);
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key);
    fast = e.altKey;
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
        const edgePan = fast ? pan * fastFactor : pan;
        dx +=
          edgeScroll(mouse.x, edge, edgePan) -
          edgeScroll(width - mouse.x, edge, edgePan);
        dy +=
          edgeScroll(mouse.y, edge, edgePan) -
          edgeScroll(height - mouse.y, edge, edgePan);
      }
      viewport.panBy(dx, dy);
    },
    isPinching: () => pinch !== null,
    reset() {
      keys.clear();
      mouse = null;
      fast = false;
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
