import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TouchHover } from './touch-hover';
import { LONG_PRESS_MS } from './use-long-press';

/** Two buttons that show what the mouse is over, the way the screens do. */
function Screen({ onRight }: { onRight: () => void }) {
  const area = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<string[]>([]);
  const [gone, setGone] = useState(false);
  const button = (id: string) => (
    <div
      onMouseEnter={() => setOver((l) => [...l, id])}
      onMouseLeave={() => setOver((l) => l.filter((o) => o !== id))}
    >
      <p id={id} title={`Tip ${id}`} />
    </div>
  );
  return (
    <>
      <TouchHover area={area} scale={1} />
      <div ref={area} onContextMenu={onRight}>
        {button('a')}
        {gone ? null : button('b')}
      </div>
      <output>{over.join()}</output>
      <i onClick={() => setGone(true)} />
    </>
  );
}

describe('TouchHover', () => {
  const onRight = vi.fn();
  let host: HTMLElement;
  let root: Root;
  const find = (q: string) => host.querySelector(q)!;
  const over = () => find('output').textContent;
  const tip = () => host.querySelector('[data-testid="touch-tip"]');

  beforeEach(async () => {
    vi.useFakeTimers();
    onRight.mockClear();
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
    await act(async () => root.render(<Screen onRight={onRight} />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const pointer = (type: string, pointerType: string, q: string) =>
    act(() => {
      find(q).dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType, pointerId: 1 })
      );
    });
  const mouse = (type: string, q: string, relatedTarget?: Element) =>
    act(() => {
      find(q).dispatchEvent(
        new MouseEvent(type, { bubbles: true, relatedTarget })
      );
    });
  const hold = async (q: string) => {
    await pointer('pointerdown', 'touch', q);
    await act(async () => vi.advanceTimersByTime(LONG_PRESS_MS));
  };
  const lift = (q: string) => pointer('pointerup', 'touch', q);

  it('hovers what a long press is on, with its tooltip, until the finger lifts', async () => {
    await hold('#a');
    expect(over()).toBe('a');
    expect(tip()!.querySelector('canvas')!.dataset.text).toBe('Tip a');
    await lift('#a');
    expect(over()).toBe('');
    expect(tip()).toBeNull();
  });

  it('is the right click too', async () => {
    await hold('#a');
    expect(onRight).toHaveBeenCalledOnce();
    await lift('#a');
    expect(onRight).toHaveBeenCalledOnce();
  });

  it('shows no hover after a tap, though the browser moves its mouse there', async () => {
    await pointer('pointerdown', 'touch', '#a');
    await lift('#a');
    await mouse('mouseover', '#a');
    await mouse('mousemove', '#a');
    expect(over()).toBe('');
  });

  it('leaves the mouse alone', async () => {
    await pointer('pointermove', 'mouse', '#a');
    await mouse('mouseover', '#a');
    await mouse('mousemove', '#a');
    expect(over()).toBe('a');
    await mouse('mouseout', '#a', find('#b'));
    await mouse('mouseover', '#b', find('#a'));
    expect(over()).toBe('b');
    await pointer('pointerdown', 'mouse', '#b');
    await act(async () => vi.advanceTimersByTime(LONG_PRESS_MS));
    expect(tip()).toBeNull();
    expect(over()).toBe('b');
  });

  it('hands over between the mouse and a finger', async () => {
    await pointer('pointermove', 'mouse', '#a');
    await mouse('mouseover', '#a');
    await hold('#b');
    expect(over()).toBe('b');
    await lift('#b');
    expect(over()).toBe('');
    // the mouse comes back where the browser thinks it already was
    await pointer('pointermove', 'mouse', '#b');
    await mouse('mousemove', '#b');
    expect(over()).toBe('b');
  });

  it('ends the hover of the screen around something that went away under the finger', async () => {
    const screenOver = vi.fn();
    find('#b').parentElement!.parentElement!.addEventListener(
      'mouseout',
      screenOver
    );
    await hold('#b');
    await mouse('click', 'i');
    await pointer('pointerup', 'touch', '#a');
    expect(screenOver).toHaveBeenCalledOnce();
    expect(tip()).toBeNull();
  });
});
