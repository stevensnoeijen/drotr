import { LINE_H } from '../ui/bitmap-font';

/** Lines a page scrolls (0x13), and how many the screen draws (0x14). */
export const PAGE_LINES = 0x13;
export const DRAWN_LINES = 0x14;
/** What one frame adds to the scroll speed while a key or the mouse pushes, and the fastest speed, in px a frame. */
const ACCELERATION = 3;
const MAX_SPEED = 0x19;
/** Pixel offset of the last page: one line, so the final line ends the screen. */
const END_OFFSET = 0x16;

/**
 * Where the help text is scrolled to: the first line shown and how many pixels it is moved up (0..LINE_H), the
 * speed of the arrows and the mouse, and the held state of the keys that act once per press. The EXE keeps this
 * between openings (0x5ea2b8, 0x5ea2bc for the battle's help, 0x5ea2c0 and 0x5ea2c4 for the council's).
 */
export interface HelpScroll {
  line: number;
  offset: number;
  speed: number;
  spaceHeld: boolean;
  pageUpHeld: boolean;
  pageDownHeld: boolean;
}

export const newHelpScroll = (): HelpScroll => ({
  line: 0,
  offset: 0,
  speed: 0,
  spaceHeld: false,
  pageUpHeld: false,
  pageDownHeld: false,
});

/** The keys held this frame, and how far the mouse moved up (negative) or down (positive) since the last one. */
export interface HelpInput {
  up: boolean;
  down: boolean;
  home: boolean;
  end: boolean;
  space: boolean;
  pageUp: boolean;
  pageDown: boolean;
  mouseDy: number;
}

/** The first line the last page starts at (0x73 of the battle's 134 lines, 0xa2 of the council's 181). */
export const lastLine = (lineCount: number) =>
  Math.max(0, lineCount - PAGE_LINES);

/**
 * One frame of the help's scrolling, `lineCount` lines long. The input is FUN_0044ba30 (the battle's, from
 * 0x44ba37) and FUN_00449bfa (the council's), the same rules; FUN_0041b290 and FUN_0041b3ab fold the pixel offset
 * into whole lines when they draw.
 */
export function stepHelpScroll(
  s: HelpScroll,
  k: HelpInput,
  lineCount: number
): void {
  const last = lastLine(lineCount);
  // Up and down, by key or by the mouse moving that way, speed up by 3 a frame; with neither and a still mouse
  // the speed falls by 1 towards 0.
  if (k.down || k.mouseDy > 0) s.speed += ACCELERATION;
  if (k.up || k.mouseDy < 0) s.speed -= ACCELERATION;
  if (!k.down && !k.up && k.mouseDy === 0) s.speed -= Math.sign(s.speed);
  s.speed = Math.max(-MAX_SPEED, Math.min(MAX_SPEED, s.speed));
  s.offset += s.speed;
  if (k.home) {
    s.line = 0;
    s.offset = 0;
    s.speed = 0;
  }
  if (k.end) {
    s.line = last;
    s.offset = END_OFFSET;
    s.speed = 0;
  }
  // A page key counts once per press: its latch is let go when the key is.
  const forward = () => {
    s.line += PAGE_LINES;
    s.speed = 0;
    if (s.line > last) {
      s.line = last;
      s.offset = END_OFFSET;
    }
  };
  if (!s.spaceHeld && k.space) {
    s.spaceHeld = true;
    forward();
  }
  if (!k.space) s.spaceHeld = false;
  if (!s.pageUpHeld && k.pageUp) {
    s.pageUpHeld = true;
    s.line -= PAGE_LINES;
    s.speed = 0;
    if (s.line < 0) {
      s.line = 0;
      s.offset = 0;
    }
  }
  if (!k.pageUp) s.pageUpHeld = false;
  if (!s.pageDownHeld && k.pageDown) {
    s.pageDownHeld = true;
    forward();
  }
  if (!k.pageDown) s.pageDownHeld = false;
  fold(s, last);
}

/** FUN_0041b290: the pixel offset carries over into the first line, and stops at the ends. */
function fold(s: HelpScroll, last: number): void {
  while (s.offset < 0) {
    if (s.line === 0) s.offset = 0;
    else {
      s.line--;
      s.offset += LINE_H;
    }
  }
  while (s.offset > LINE_H) {
    if (s.line < last) {
      s.line++;
      s.offset -= LINE_H;
    } else s.offset = LINE_H;
  }
}

/** The lines on screen: their index and their y (the text starts at y 30), as FUN_0041b290 places them. */
export function visibleLines(
  s: HelpScroll,
  lineCount: number
): { index: number; y: number }[] {
  const out: { index: number; y: number }[] = [];
  for (let i = 0; i < DRAWN_LINES && s.line + i < lineCount; i++)
    out.push({ index: s.line + i, y: 0x1e + i * LINE_H - s.offset });
  return out;
}

/**
 * The scroll of the battle's help and of the council's, each kept from one opening to the next for the whole run
 * (the EXE's globals 0x5ea2b8.. and 0x5ea2c0..).
 */
export const helpScrolls = {
  battle: newHelpScroll(),
  council: newHelpScroll(),
};
