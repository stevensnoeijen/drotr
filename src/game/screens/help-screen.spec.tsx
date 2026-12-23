import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import { HelpScreen } from './help-screen';
import { newHelpScroll, type HelpScroll } from './help-scroll';
import { helpScreenLines } from './help-text';

// The help screen's keys and mouse. The art is stubbed.
vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));

/** The 134 lines of the battle's help (the EXE's pointer table at 0x46bc80). */
const lines = helpScreenLines('battle');
/** A frame of the help at the default game speed: 20 a second. */
const FRAME_MS = 50;

describe('the help text', () => {
  it('has every line of the EXE’s tables, blank ones included', () => {
    expect(lines).toHaveLength(134);
    expect(helpScreenLines('council')).toHaveLength(181);
    expect(lines[0]).toBe('   ---=== N A V I G A T E   H E L P ===---');
    expect(lines.slice(1, 3)).toEqual([
      '',
      'Use ARROW keys or Mouse to scroll up or down.',
    ]);
    expect(lines[133]).toBe('wish to save to another directory.');
  });
});

describe('the help screen', () => {
  let host: HTMLElement;
  let root: Root;
  let scroll: HelpScroll;
  const onClose = vi.fn();
  /** Keys that got past the help to the screen behind it. */
  const behind = vi.fn();
  const key = (
    type: 'keydown' | 'keyup',
    k: string,
    init: KeyboardEventInit = {}
  ) =>
    act(async () => {
      dispatchEvent(
        new KeyboardEvent(type, {
          key: k,
          bubbles: true,
          cancelable: true,
          ...init,
        })
      );
    });
  const frames = (n: number) =>
    act(async () => vi.advanceTimersByTime(n * FRAME_MS));

  beforeEach(() => {
    vi.useFakeTimers();
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
    onClose.mockClear();
    behind.mockClear();
    addEventListener('keydown', behind);
    scroll = newHelpScroll();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    return act(async () =>
      root.render(
        <HelpScreen
          art={{ crop: () => ({}) } as unknown as Art}
          lines={lines}
          scroll={scroll}
          onClose={onClose}
        />
      )
    );
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    removeEventListener('keydown', behind);
    vi.useRealTimers();
  });

  it('scrolls down with the arrow key, faster each frame, and slows when it is let go', async () => {
    await key('keydown', 'ArrowDown');
    await frames(3);
    expect(scroll.speed).toBe(9);
    await key('keyup', 'ArrowDown');
    // The frame after it is let go still sees it, so a tap shorter than a frame is not lost.
    await frames(1);
    expect(scroll.speed).toBe(12);
    await frames(2);
    expect(scroll.speed).toBe(10);
  });

  it('does not lose a key tapped and let go between two frames', async () => {
    await key('keydown', ' ');
    await key('keyup', ' ');
    await frames(1);
    expect(scroll.line).toBe(19);
  });

  it('goes with a finger that drags the text, and stays open', async () => {
    const finger = (type: string, clientY: number, pointerType = 'touch') =>
      act(async () => {
        host
          .querySelector('[data-testid="help"]')!
          .dispatchEvent(
            new PointerEvent(type, { bubbles: true, clientY, pointerType })
          );
      });
    await finger('pointerdown', 300);
    await finger('pointermove', 280);
    await frames(1);
    expect(scroll.speed).toBe(3);
    await finger('pointermove', 320);
    await frames(1);
    expect(scroll.speed).toBe(0);
    await finger('pointerup', 320);
    // the mouse scrolls with its own events
    await finger('pointerdown', 300, 'mouse');
    await finger('pointermove', 280, 'mouse');
    await frames(1);
    expect(scroll.speed).toBe(0);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('scrolls a page with Space once per press, and to the ends with End and Home', async () => {
    await key('keydown', ' ');
    await frames(3);
    expect(scroll.line).toBe(19);
    await key('keyup', ' ');
    await key('keydown', 'PageDown');
    await frames(1);
    expect(scroll.line).toBe(38);
    await key('keyup', 'PageDown');
    await key('keydown', 'End');
    await frames(1);
    expect([scroll.line, scroll.offset]).toEqual([0x73, 0x16]);
    await key('keyup', 'End');
    await frames(1);
    await key('keydown', 'Home');
    await frames(1);
    expect([scroll.line, scroll.offset]).toEqual([0, 0]);
  });

  it('scrolls with the mouse moving down', async () => {
    await act(async () => {
      const e = new MouseEvent('mousemove', { bubbles: true });
      Object.defineProperty(e, 'movementY', { value: 14 });
      dispatchEvent(e);
    });
    await frames(1);
    expect(scroll.speed).toBe(3);
    await frames(1);
    expect(scroll.speed).toBe(2);
  });

  it.each(['Escape', 'Enter'])(
    'closes on %s, which nothing behind it sees',
    async (k) => {
      await key('keydown', k);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(behind).not.toHaveBeenCalled();
      // The caller takes the help away.
      await act(async () => root.render(null));
      // The key held on after the close, as a repeat, is still kept from the battle until it is let go.
      await key('keydown', k, { repeat: true });
      expect(behind).not.toHaveBeenCalled();
      await key('keyup', k);
      await key('keydown', k);
      expect(behind).toHaveBeenCalledTimes(1);
    }
  );

  it('keeps every other key from the screen behind', async () => {
    await key('keydown', 'a');
    await key('keydown', 'w');
    await key('keydown', 'F9');
    expect(behind).not.toHaveBeenCalled();
  });

  it('closes on a left click, but not on the end of the click that opened it', async () => {
    const help = host.querySelector<HTMLElement>('[data-testid="help"]')!;
    await act(async () => help.click());
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => {
      help.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0 })
      );
      help.click();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
