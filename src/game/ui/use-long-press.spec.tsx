import { act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LONG_PRESS_MS, TOUCH_SLOP, useLongPress } from './use-long-press';

const onPress = vi.fn();
const onRelease = vi.fn();
const onClick = vi.fn();
const onContextMenu = vi.fn();

function Screen() {
  const area = useRef<HTMLDivElement>(null);
  useLongPress(area, { onPress, onRelease });
  return (
    <>
      <div ref={area}>
        <p id="in" onClick={onClick} onContextMenu={onContextMenu} />
        <input />
      </div>
      <p id="out" onClick={onClick} />
    </>
  );
}

describe('useLongPress', () => {
  let host: HTMLElement;
  let root: Root;
  const find = (q: string) => host.querySelector(q)!;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(<Screen />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  /** Sends a pointer event, a finger's unless said otherwise. */
  const pointer = (type: string, init: PointerEventInit = {}, q = '#in') =>
    find(q).dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        pointerType: 'touch',
        pointerId: 1,
        clientX: 100,
        clientY: 100,
        ...init,
      })
    );
  /** Sends an event the browser makes up itself; false when it was prevented. */
  const native = (type: string, q = '#in') =>
    find(q).dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true })
    );

  it('reports a finger that rests for 450 ms, until it lifts', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(onPress).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onPress).toHaveBeenCalledExactlyOnceWith({
      target: find('#in'),
      x: 100,
      y: 100,
    });
    expect(onRelease).not.toHaveBeenCalled();
    pointer('pointerup');
    expect(onRelease).toHaveBeenCalledOnce();
  });

  it('does not click when the finger lifts after a long press', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer('pointerup');
    native('click');
    expect(onClick).not.toHaveBeenCalled();
    // the next touch is a new one
    pointer('pointerdown');
    pointer('pointerup');
    native('click');
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('leaves a short tap a click', () => {
    pointer('pointerdown');
    vi.advanceTimersByTime(LONG_PRESS_MS - 100);
    pointer('pointerup');
    native('click');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onClick).toHaveBeenCalledOnce();
    expect(onPress).not.toHaveBeenCalled();
    expect(onRelease).not.toHaveBeenCalled();
  });

  it('allows a trembling finger, and takes one that strays as a drag', () => {
    pointer('pointerdown');
    pointer('pointermove', { clientX: 100 + TOUCH_SLOP });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onPress).toHaveBeenCalledOnce();
    // once pressed, moving on does not let go
    pointer('pointermove', { clientX: 200 });
    expect(onRelease).not.toHaveBeenCalled();
    pointer('pointerup', { clientX: 200 });

    pointer('pointerdown');
    pointer('pointermove', { clientY: 100 + TOUCH_SLOP + 1 });
    pointer('pointermove');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('ends when the browser takes the touch away, or a second finger comes down', () => {
    pointer('pointerdown');
    pointer('pointercancel');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onPress).not.toHaveBeenCalled();

    pointer('pointerdown');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer('pointerdown', { pointerId: 2 });
    expect(onRelease).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(onPress).toHaveBeenCalledOnce();
  });

  it('is for touch only, inside its area, and not for text fields', () => {
    pointer('pointerdown', { pointerType: 'mouse' });
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer('pointerup', { pointerType: 'mouse' });
    pointer('pointerdown', {}, '#out');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer('pointerup', {}, '#out');
    pointer('pointerdown', {}, 'input');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(native('contextmenu', 'input')).toBe(true);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("keeps the browser's context menu away from a touch, and leaves the right click", () => {
    expect(native('contextmenu')).toBe(true);
    expect(onContextMenu).toHaveBeenCalledOnce();
    pointer('pointerdown');
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(native('contextmenu')).toBe(false);
    pointer('pointerup');
    expect(native('contextmenu')).toBe(false);
    expect(onContextMenu).toHaveBeenCalledOnce();
  });
});
