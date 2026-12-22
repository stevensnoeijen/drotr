import { describe, expect, it } from 'vitest';

import {
  lastLine,
  newHelpScroll,
  stepHelpScroll,
  visibleLines,
  type HelpInput,
} from './help-scroll';

// The battle's help is 134 lines (pointer table 0x46bc80), the council's 181 (0x46be98): the last first lines
// the EXE stops at are 0x73 and 0xa2 (FUN_0044ba30, FUN_00449bfa).
const BATTLE = 134;
const COUNCIL = 181;
const idle: HelpInput = {
  up: false,
  down: false,
  home: false,
  end: false,
  space: false,
  pageUp: false,
  pageDown: false,
  mouseDy: 0,
};
const press = (k: Partial<HelpInput>): HelpInput => ({ ...idle, ...k });

describe('the help scroll', () => {
  it('stops at the EXE last first lines', () => {
    expect(lastLine(BATTLE)).toBe(0x73);
    expect(lastLine(COUNCIL)).toBe(0xa2);
    expect(lastLine(5)).toBe(0);
  });

  it('speeds up by 3 a frame while Down is held, to at most 25 pixels', () => {
    const s = newHelpScroll();
    const speeds: number[] = [];
    for (let i = 0; i < 10; i++) {
      stepHelpScroll(s, press({ down: true }), BATTLE);
      speeds.push(s.speed);
    }
    expect(speeds).toEqual([3, 6, 9, 12, 15, 18, 21, 24, 25, 25]);
  });

  it('carries the pixels over into lines of 22 pixels', () => {
    const s = newHelpScroll();
    // 3 + 6 + 9 + 12 = 30 px: one line and 8 pixels.
    for (let i = 0; i < 4; i++)
      stepHelpScroll(s, press({ down: true }), BATTLE);
    expect([s.line, s.offset]).toEqual([1, 8]);
  });

  it('slows by 1 a frame when nothing pushes, and by the mouse too', () => {
    const s = newHelpScroll();
    for (let i = 0; i < 3; i++)
      stepHelpScroll(s, press({ down: true }), BATTLE);
    expect(s.speed).toBe(9);
    stepHelpScroll(s, idle, BATTLE);
    expect(s.speed).toBe(8);
    // The mouse moving down pushes like Down, and a still mouse lets the speed fall.
    stepHelpScroll(s, press({ mouseDy: 12 }), BATTLE);
    expect(s.speed).toBe(11);
    stepHelpScroll(s, press({ mouseDy: -3 }), BATTLE);
    expect(s.speed).toBe(8);
    const up = newHelpScroll();
    up.line = 40;
    for (let i = 0; i < 3; i++) stepHelpScroll(up, press({ up: true }), BATTLE);
    expect(up.speed).toBe(-9);
    stepHelpScroll(up, idle, BATTLE);
    expect(up.speed).toBe(-8);
  });

  it('does not scroll above the first line', () => {
    const s = newHelpScroll();
    stepHelpScroll(s, press({ up: true }), BATTLE);
    expect([s.line, s.offset]).toEqual([0, 0]);
  });

  it('jumps to the start with Home and to the last page with End', () => {
    const s = newHelpScroll();
    stepHelpScroll(s, press({ end: true }), BATTLE);
    expect([s.line, s.offset, s.speed]).toEqual([0x73, 0x16, 0]);
    stepHelpScroll(s, press({ home: true }), BATTLE);
    expect([s.line, s.offset, s.speed]).toEqual([0, 0, 0]);
  });

  it('moves a page of 19 lines once per press of Space, PgDn or PgUp', () => {
    const s = newHelpScroll();
    stepHelpScroll(s, press({ space: true }), BATTLE);
    expect(s.line).toBe(19);
    // Held: no repeat.
    stepHelpScroll(s, press({ space: true }), BATTLE);
    expect(s.line).toBe(19);
    stepHelpScroll(s, idle, BATTLE);
    stepHelpScroll(s, press({ pageDown: true }), BATTLE);
    expect(s.line).toBe(38);
    stepHelpScroll(s, idle, BATTLE);
    stepHelpScroll(s, press({ pageUp: true }), BATTLE);
    expect(s.line).toBe(19);
  });

  it('ends on the last page, one line moved up, after the last page key', () => {
    const s = newHelpScroll();
    for (let i = 0; i < 7; i++) {
      stepHelpScroll(s, press({ pageDown: true }), BATTLE);
      stepHelpScroll(s, idle, BATTLE);
    }
    // 6 pages reach line 114; the 7th would be 133, past 0x73.
    expect([s.line, s.offset]).toEqual([0x73, 0x16]);
  });

  it('stops at the top with PgUp from a short way down', () => {
    const s = newHelpScroll();
    s.line = 5;
    s.offset = 9;
    stepHelpScroll(s, press({ pageUp: true }), BATTLE);
    expect([s.line, s.offset]).toEqual([0, 0]);
  });

  it('keeps the offset at one line at the end when the arrows push on', () => {
    const s = newHelpScroll();
    stepHelpScroll(s, press({ end: true }), BATTLE);
    stepHelpScroll(s, press({ down: true }), BATTLE);
    expect([s.line, s.offset]).toEqual([0x73, 22]);
  });

  it('draws 20 lines from the first, each 22 pixels below the last, from y 30', () => {
    const s = newHelpScroll();
    s.line = 3;
    s.offset = 8;
    const v = visibleLines(s, BATTLE);
    expect(v).toHaveLength(20);
    expect(v[0]).toEqual({ index: 3, y: 22 });
    expect(v[19]).toEqual({ index: 22, y: 440 });
    // Near the end there are fewer lines than 20.
    s.line = 0x73;
    expect(visibleLines(s, BATTLE)).toHaveLength(134 - 0x73);
  });
});
