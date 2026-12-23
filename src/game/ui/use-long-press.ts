import { useEffect, useRef, type RefObject } from 'react';

/** How long a finger rests on the same spot before it is a long press, in ms. */
export const LONG_PRESS_MS = 450;
/** How far a finger may stray, in CSS pixels, before the touch is a drag instead of a tap or a long press. */
export const TOUCH_SLOP = 10;
/** The browser sends the mouse events and click of a touch right after the finger lifts; those later are other input. */
const LIFT_MS = 500;

/** What keeps the browser's own long press: text to edit, and links to copy. */
const NATIVE = 'input, textarea, select, a[href]';

/** Whether a finger that went down at `from` and is now at `to` has strayed too far for a tap. */
export const strayed = (
  from: { x: number; y: number },
  to: { x: number; y: number }
) => Math.hypot(to.x - from.x, to.y - from.y) > TOUCH_SLOP;

export interface LongPress {
  /** What the finger rests on. */
  target: Element;
  /** Where, in client pixels. */
  x: number;
  y: number;
}

/**
 * Reports long presses by touch inside `area`: `onPress` after LONG_PRESS_MS with the finger still in place, and
 * `onRelease` when it lifts, however far it moved in between. Lifting after a long press does not click, and the
 * browser's own context menu on a long press stays away. Touch is told from the mouse by the pointer's type, so a
 * device with both keeps both; a short tap, the mouse and a pen are left alone. A second finger ends the press.
 */
export function useLongPress(
  area: RefObject<Element | null>,
  handlers: { onPress: (press: LongPress) => void; onRelease: () => void }
) {
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    let touch: { id: number; x: number; y: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pressed = false;
    /** While `onPress` runs, which may send events of its own. */
    let reporting = false;
    let lifted = -Infinity;

    const inside = (target: EventTarget | null): target is Element =>
      target instanceof Element && !!area.current?.contains(target);
    const end = () => {
      clearTimeout(timer);
      touch = null;
      if (!pressed) return;
      pressed = false;
      latest.current.onRelease();
    };
    const down = (e: PointerEvent) => {
      lifted = -Infinity;
      const other = touch !== null;
      end();
      const { target, clientX: x, clientY: y } = e;
      if (other || e.pointerType !== 'touch') return;
      if (!inside(target) || target.closest(NATIVE)) return;
      touch = { id: e.pointerId, x, y };
      timer = setTimeout(() => {
        pressed = true;
        reporting = true;
        latest.current.onPress({ target, x, y });
        reporting = false;
      }, LONG_PRESS_MS);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== touch?.id || pressed) return;
      if (strayed(touch, { x: e.clientX, y: e.clientY })) clearTimeout(timer);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== touch?.id) return;
      if (pressed) lifted = e.timeStamp;
      end();
    };
    /** Once pressed, a wandering finger does not scroll the page, which would take the touch away. */
    const hold = (e: TouchEvent) => {
      if (pressed && e.cancelable) e.preventDefault();
    };
    const drop = (e: Event) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    const afterPress = (e: Event) =>
      e.timeStamp - lifted < LIFT_MS && inside(e.target);
    const click = (e: Event) => {
      if (afterPress(e)) drop(e);
    };
    // Android opens its menu while the finger is down, Windows when it lifts.
    const menu = (e: Event) => {
      if (!reporting && (touch || afterPress(e))) drop(e);
    };

    const capture = { capture: true };
    const active = { capture: true, passive: false };
    addEventListener('pointerdown', down, capture);
    addEventListener('pointermove', move, capture);
    addEventListener('pointerup', up, capture);
    addEventListener('pointercancel', up, capture);
    addEventListener('touchmove', hold, active);
    addEventListener('mousedown', click, capture);
    addEventListener('mouseup', click, capture);
    addEventListener('click', click, capture);
    addEventListener('contextmenu', menu, capture);
    return () => {
      end();
      removeEventListener('pointerdown', down, capture);
      removeEventListener('pointermove', move, capture);
      removeEventListener('pointerup', up, capture);
      removeEventListener('pointercancel', up, capture);
      removeEventListener('touchmove', hold, active);
      removeEventListener('mousedown', click, capture);
      removeEventListener('mouseup', click, capture);
      removeEventListener('click', click, capture);
      removeEventListener('contextmenu', menu, capture);
    };
  }, [area]);
}
