import type { Point } from '../grid/pathfinding';
import { createLongPress } from './long-press';

/** A rectangle in view pixels. */
export interface ViewRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The modifier keys held when a selection gesture ends. */
export interface SelectModifiers {
  shift: boolean;
  ctrl: boolean;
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
  /** The same for a finger, which is never as still as a mouse. */
  touchDragThreshold?: number;
  /** How far apart (view pixels) the two taps of a double tap may be. */
  doubleTapDistance?: number;
  /** Every mouse move, with whether it is over the play area (e.g. to pick a cursor). A finger does not hover. */
  onHover?: (p: Point, inView: boolean) => void;
  /** The pointer left the element (or a touch ended): it hovers over nothing. */
  onLeave?: () => void;
  /** A pan drag (middle button) moved by (dx, dy) view pixels. */
  onPan?: (dx: number, dy: number) => void;
  /** The selection rectangle being dragged, or null once it is gone. */
  onBox?: (box: ViewRect | null) => void;
  /** A left click that did not drag; return true when it was used (then the selection stays). */
  onClick?: (p: Point) => boolean;
  /**
   * A finger's tap that `onClick` did not use, before it selects: a finger
   * has no right button, so the game may take it as an order. Return true
   * when it did (then the selection stays). The second tap of a double tap
   * is never offered, as it belongs to the unit the first one selected.
   */
  onTap?: (p: Point) => boolean;
  /**
   * A finger stayed down at `p`. Return true when that did something: then
   * the finger taps and drags no more, and `onLongPressEnd` follows. Else it
   * goes on as if it had just gone down.
   */
  onLongPress?: (p: Point) => boolean;
  /** The finger of a used long press was lifted, or a pinch or `cancel` ended it. */
  onLongPressEnd?: () => void;
  /**
   * A finished selection: a drag from `a` to `b`, or a click at `b`, with the
   * modifiers held at the release.
   */
  onSelect?: (
    a: Point,
    b: Point,
    dragged: boolean,
    mods: SelectModifiers
  ) => void;
  /**
   * A left click that follows another one closely in time and place, neither
   * pressed with Shift or Ctrl. Fires
   * after that click's own `onSelect`. It is built from the press events, so
   * the second press of a fast double-click is never missed.
   */
  onDoubleClick?: (p: Point, byTouch: boolean) => void;
  /** Longest gap (ms) between the presses of a double-click or double tap. */
  doubleClickMs?: number;
  /** A right click: an order for the selected units; `queue` when Shift is held. */
  onOrder?: (p: Point, mods: { queue: boolean }) => void;
}

export interface PointerInput {
  /** Whether a press is being held (a selection or pan drag may be under way). */
  dragging(): boolean;
  /** Drops a press being held, as if it never started (e.g. when the game pauses). */
  cancel(): void;
  destroy(): void;
}

/**
 * The RTS pointer scheme on a canvas: drag a box to select, click to select
 * or act on what is under the pointer, right-click to order, and drag with
 * the middle button to pan. A finger drags a box or taps, where a tap is a
 * click that `onTap` may turn into an order; two fingers belong to the
 * camera (`isPinching`).
 */
export function bindPointerInput(opts: PointerInputOptions): PointerInput {
  const {
    element,
    dragThreshold = 4,
    touchDragThreshold = 10,
    doubleTapDistance = 24,
    doubleClickMs = 400,
  } = opts;
  const isTouch = (e: PointerEvent) => e.pointerType === 'touch';
  const pinching = opts.isPinching ?? (() => false);
  const local = (e: PointerEvent) => opts.toView(e.clientX, e.clientY);
  let drag: {
    /** The pointer that pressed: other fingers do not move or end its drag. */
    id: number;
    x: number;
    y: number;
    moved: boolean;
    pan: boolean;
    double: boolean;
  } | null = null;
  /** The last unmodified left press (or tap that selected), to spot a double-click. */
  let lastPress: { x: number; y: number; t: number } | null = null;
  const longPress = createLongPress({ distance: touchDragThreshold });
  const dropDrag = () => {
    if (drag) opts.onBox?.(null);
    drag = null;
  };
  const cancel = () => {
    dropDrag();
    if (longPress.cancel()) opts.onLongPressEnd?.();
  };

  const onDown = (e: PointerEvent) => {
    const p = local(e);
    if (pinching()) {
      cancel();
      lastPress = null;
      return;
    }
    if (!opts.inView(p)) return;
    if (e.button === 2) {
      opts.onOrder?.(p, { queue: e.shiftKey });
      return;
    }
    const pan = e.button === 1;
    const plain = e.button === 0 && !e.shiftKey && !e.ctrlKey;
    const double =
      plain &&
      !!lastPress &&
      e.timeStamp - lastPress.t <= doubleClickMs &&
      Math.hypot(p.x - lastPress.x, p.y - lastPress.y) <=
        (isTouch(e) ? doubleTapDistance : dragThreshold * 2);
    // A third press starts a new pair rather than a second double-click.
    lastPress = plain && !double ? { ...p, t: e.timeStamp } : null;
    drag = { id: e.pointerId, ...p, moved: false, pan, double };
    if (isTouch(e))
      longPress.press(e.pointerId, p, () => {
        if (!opts.onLongPress?.(p)) return false;
        dropDrag();
        lastPress = null;
        return true;
      });
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    if (!isTouch(e)) opts.onHover?.(p, opts.inView(p));
    if (pinching()) {
      cancel();
      return;
    }
    longPress.move(e.pointerId, p);
    if (drag?.id !== e.pointerId) return;
    drag.moved ||=
      Math.hypot(p.x - drag.x, p.y - drag.y) >
      (isTouch(e) ? touchDragThreshold : dragThreshold);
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
    if (longPress.release(e.pointerId)) opts.onLongPressEnd?.();
    if (drag?.id !== e.pointerId) return;
    const d = drag;
    dropDrag();
    if (d.pan) return;
    const p = local(e);
    if (isTouch(e)) {
      // The system took the finger away (a swipe from the edge, a call): it chose nothing.
      const used =
        e.type === 'pointercancel' ||
        (!d.moved && (opts.onClick?.(p) || (!d.double && opts.onTap?.(p))));
      // Only a tap that selects can be the first of a double tap.
      if (used || d.moved) lastPress = null;
      if (used) return;
    } else if (!d.moved && opts.onClick?.(p)) return;
    opts.onSelect?.({ x: d.x, y: d.y }, p, d.moved, {
      shift: e.shiftKey,
      ctrl: e.ctrlKey,
    });
    if (d.double && !d.moved) opts.onDoubleClick?.(p, isTouch(e));
  };
  const onLeave = () => opts.onLeave?.();
  const noMenu = (e: Event) => e.preventDefault();

  element.addEventListener('contextmenu', noMenu);
  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onUp);
  element.addEventListener('pointerleave', onLeave);
  element.style.touchAction = 'none';

  return {
    dragging: () => drag !== null,
    cancel,
    destroy() {
      longPress.cancel();
      element.removeEventListener('contextmenu', noMenu);
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
      element.removeEventListener('pointerleave', onLeave);
    },
  };
}
