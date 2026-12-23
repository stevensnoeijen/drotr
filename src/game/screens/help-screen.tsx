import { useEffect, useMemo, useRef, type ReactNode } from 'react';

import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import { battleFramePeriodMs } from '../ui/settings';
import { ArtImage } from '../ui/art-image';
import { stageStyle, useScreenScale } from './screen-scale';
import { cursorCss } from '../ui/cursor';
import { drawBitmapText } from '../ui/bitmap-font';
import {
  stepHelpScroll,
  visibleLines,
  type HelpInput,
  type HelpScroll,
} from './help-scroll';

/** The text is clipped to y 25..455 (DAT_005ea2a8 and DAT_0046b970), and starts at x 30 (DAT_0046c16c). */
const CLIP_TOP = 0x19;
const CLIP_BOTTOM = 0x1c7;
const TEXT_X = 0x1e;

/** What each scrolling key is, by `KeyboardEvent.key`. */
const KEYS: Record<string, Exclude<keyof HelpInput, 'mouseDy'>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  Home: 'home',
  End: 'end',
  ' ': 'space',
  PageUp: 'pageUp',
  PageDown: 'pageDown',
};

/**
 * The F1 help (FUN_0044ba30's help branch from 0x44ba3f for the battle, FUN_0043cc3a and FUN_00449bfa for the
 * council): the menu's background (the rect at 0x46b7a8) with the help lines in the credits bitmap font
 * (FUN_0041b290, FUN_0041b3ab), scrolled by `scroll`, which the caller keeps for the whole session as the EXE does.
 * Up and Down, the mouse moving up or down, Home, End, PgUp, PgDn and Space scroll it; a left click, Enter or Esc
 * closes it. Every other key is swallowed while it is open (the battle and the council behind it get none).
 * A finger scrolls it as it drags the text along, and a tap closes it.
 * One frame is one battle frame of the game speed. It fills its 640x480 parent.
 */
export function HelpScreen({
  art,
  lines,
  scroll,
  speed = 50,
  onClose,
}: {
  art: Art;
  lines: readonly string[];
  scroll: HelpScroll;
  /** The Game speed slider, which sets the frame period. */
  speed?: number;
  onClose: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const sheet = useMemo(() => art.crop('credits', rect(0, 0, 640, 524)), [art]);
  const pressedDown = useRef(false);
  /** How far the mouse moved since the last frame, down positive. */
  const mouse = useRef(0);
  /** Where a finger on the screen was last. */
  const fingerY = useRef<number | null>(null);

  useEffect(() => {
    const held = new Set<string>();
    // Keys let go since the last frame: they still count in the next, so a tap shorter than a frame is not lost.
    const released = new Set<string>();
    mouse.current = 0;
    const draw = () => {
      const ctx = canvas.current?.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, 640, 480);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, CLIP_TOP, 640, CLIP_BOTTOM - CLIP_TOP);
      ctx.clip();
      for (const { index, y } of visibleLines(scroll, lines.length))
        drawBitmapText(ctx, sheet, lines[index], TEXT_X, y);
      ctx.restore();
    };
    const frame = () => {
      const input: HelpInput = {
        up: false,
        down: false,
        home: false,
        end: false,
        space: false,
        pageUp: false,
        pageDown: false,
        mouseDy: mouse.current,
      };
      for (const key of held) if (key in KEYS) input[KEYS[key]] = true;
      mouse.current = 0;
      for (const key of released) held.delete(key);
      released.clear();
      stepHelpScroll(scroll, input, lines.length);
      draw();
    };
    const down = (e: KeyboardEvent) => {
      e.stopImmediatePropagation();
      if (e.key === 'Enter' || e.key === 'Escape') {
        // The EXE waits for the key to be let go before it goes on, so a held Esc does not open the menu next.
        swallowUntilReleased(e.key);
        close.current();
      } else {
        held.add(e.key);
        released.delete(e.key);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (held.has(e.key)) released.add(e.key);
    };
    const move = (e: MouseEvent) => {
      mouse.current += e.movementY;
    };
    const blur = () => {
      held.clear();
      released.clear();
    };
    addEventListener('keydown', down, true);
    addEventListener('keyup', up, true);
    addEventListener('mousemove', move, true);
    addEventListener('blur', blur);
    const timer = setInterval(frame, battleFramePeriodMs(speed));
    draw();
    return () => {
      clearInterval(timer);
      removeEventListener('keydown', down, true);
      removeEventListener('keyup', up, true);
      removeEventListener('mousemove', move, true);
      removeEventListener('blur', blur);
    };
  }, [lines, scroll, sheet, speed]);

  return (
    <div
      data-testid="help"
      // Closes on a left click that began here: the click that opened the help ends here too, and must not close it.
      onPointerDown={(e) => {
        if (e.button === 0) pressedDown.current = true;
        fingerY.current = e.pointerType === 'touch' ? e.clientY : null;
      }}
      onPointerMove={(e) => {
        if (e.pointerType !== 'touch' || fingerY.current === null) return;
        // The text goes with the finger: up shows what is below, as the mouse moving down does.
        mouse.current += fingerY.current - e.clientY;
        fingerY.current = e.clientY;
      }}
      onPointerUp={() => {
        fingerY.current = null;
      }}
      onPointerCancel={() => {
        fingerY.current = null;
      }}
      onClick={() => pressedDown.current && close.current()}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 50,
        background: '#000',
        overflow: 'hidden',
        touchAction: 'none',
      }}
    >
      <ArtImage art={art} sheet="menu" src={rect(0, 0, 640, 480)} />
      <canvas
        ref={canvas}
        width={640}
        height={480}
        style={{ position: 'absolute', inset: 0, imageRendering: 'pixelated' }}
      />
    </div>
  );
}

/** Keeps a key that closed the help from reaching anything else until it is let go. */
function swallowUntilReleased(key: string) {
  const swallow = (e: KeyboardEvent) => {
    if (e.key === key) e.stopImmediatePropagation();
  };
  const stop = () => {
    removeEventListener('keydown', swallow, true);
    removeEventListener('keyup', release, true);
    removeEventListener('blur', stop);
  };
  const release = (e: KeyboardEvent) => {
    if (e.key === key) stop();
  };
  addEventListener('keydown', swallow, true);
  addEventListener('keyup', release, true);
  addEventListener('blur', stop);
}

/**
 * The 640x480 stage the help sits on over the battle, which fills the window: scaled to fit it and centred, the
 * way the app shell shows the other screens.
 */
export function HelpStage({
  art,
  children,
}: {
  art: Art;
  children: ReactNode;
}) {
  const scale = useScreenScale();
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20,
        background: '#000',
        cursor: cursorCss(art, 'menu', scale),
      }}
    >
      <div
        style={{
          ...stageStyle(scale),
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        {children}
      </div>
    </div>
  );
}
