import type { Point } from '../grid/pathfinding';

/** A rectangle in view pixels. */
export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PointerInputOptions {
  /** Element the pointer events come from (the canvas). */
  element: HTMLElement;
  /** A client position in view pixels (relative to the play area). */
  toView: (clientX: number, clientY: number) => Point;
  /** Whether a view pixel lies in the play area; presses outside it are left alone. */
  inView: (p: Point) => boolean;
  /** True while a pinch gesture owns the pointers: presses then start nothing. */
  isPinching?: () => boolean;
  /** How far (view pixels) the pointer must travel before a press becomes a drag. */
  dragThreshold?: number;
  /** Every pointer move, with whether it is over the play area (e.g. to pick a cursor). */
  onHover?: (p: Point, inView: boolean) => void;
  /** A pan drag (middle button, or shift + left button) moved by (dx, dy) view pixels. */
  onPan?: (dx: number, dy: number) => void;
  /** The selection rectangle being dragged, or null once it is gone. */
  onBox?: (box: ViewRect | null) => void;
  /** A left click that did not drag; return true when it was used (then the selection stays). */
  onClick?: (p: Point) => boolean;
  /** A finished selection: a drag from `a` to `b`, or a click at `b`. */
  onSelect?: (a: Point, b: Point, dragged: boolean) => void;
  /** A right click: an order for the selected units. */
  onOrder?: (p: Point) => void;
}

export interface PointerInput {
  /** Whether a press is being held (a selection or pan drag may be under way). */
  dragging(): boolean;
  destroy(): void;
}

/**
 * The RTS pointer scheme on a canvas: drag a box to select, click to select
 * or act on what is under the pointer, right-click to order, and drag with
 * the middle button (or shift) to pan.
 */
export function bindPointerInput(opts: PointerInputOptions): PointerInput {
  const { element, dragThreshold = 4 } = opts;
  const pinching = opts.isPinching ?? (() => false);
  const local = (e: PointerEvent) => opts.toView(e.clientX, e.clientY);
  let drag: { x: number; y: number; moved: boolean; pan: boolean } | null =
    null;
  const cancel = () => {
    if (drag) opts.onBox?.(null);
    drag = null;
  };

  const onDown = (e: PointerEvent) => {
    const p = local(e);
    if (pinching()) {
      cancel();
      return;
    }
    if (!opts.inView(p)) return;
    if (e.button === 2) {
      opts.onOrder?.(p);
      return;
    }
    drag = { ...p, moved: false, pan: e.button === 1 || e.shiftKey };
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    opts.onHover?.(p, opts.inView(p));
    if (pinching()) {
      cancel();
      return;
    }
    if (!drag) return;
    drag.moved ||= Math.hypot(p.x - drag.x, p.y - drag.y) > dragThreshold;
    if (!drag.moved) return;
    if (drag.pan) {
      opts.onPan?.(e.movementX, e.movementY);
    } else {
      opts.onBox?.({
        x: Math.min(drag.x, p.x),
        y: Math.min(drag.y, p.y),
        width: Math.abs(p.x - drag.x),
        height: Math.abs(p.y - drag.y),
      });
    }
  };
  const onUp = (e: PointerEvent) => {
    if (!drag) return;
    const d = drag;
    cancel();
    if (d.pan) return;
    const p = local(e);
    if (!d.moved && opts.onClick?.(p)) return;
    opts.onSelect?.({ x: d.x, y: d.y }, p, d.moved);
  };
  const noMenu = (e: Event) => e.preventDefault();

  element.addEventListener('contextmenu', noMenu);
  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onUp);
  element.style.touchAction = 'none';

  return {
    dragging: () => drag !== null,
    destroy() {
      element.removeEventListener('contextmenu', noMenu);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
    },
  };
}
