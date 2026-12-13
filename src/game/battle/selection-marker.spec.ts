import { describe, expect, it } from 'vitest';

import {
  BLUE,
  GREEN,
  RED,
  WHITE,
  YELLOW,
  healthColor,
  mindColor,
  selectionMarker,
} from './selection-marker';

describe('selection marker (FUN_00454f20)', () => {
  it('colours the bar green from half health, yellow from a quarter, else red', () => {
    expect(healthColor(1)).toBe(GREEN);
    expect(healthColor(0.5)).toBe(GREEN);
    expect(healthColor(0.49)).toBe(YELLOW);
    expect(healthColor(0.25)).toBe(YELLOW);
    expect(healthColor(0.24)).toBe(RED);
    expect(healthColor(0)).toBe(RED);
  });

  it('lights the state of mind yellow, blue or red', () => {
    expect(mindColor('coward')).toBe(0xffff00);
    expect(mindColor('normal')).toBe(0x4040ff);
    expect(mindColor('berserk')).toBe(0xff0000);
  });

  it('boxes a 32 px sprite (inset 6) on its 20 px cell', () => {
    // Centre of the cell at (100, 60): sprite at (84, 44), box from (90, 50).
    const m = selectionMarker({
      centre: { x: 100, y: 60 },
      size: 32,
      inset: 6,
      health: 1,
      mind: 'normal',
      veteran: false,
    });
    expect(m).toMatchObject({ x0: 90, y0: 50, x1: 110, y1: 70 });
    // __ftol((32 - 12 - 2) * 1) + 1: the whole row between the sides.
    expect(m.fill).toBe(19);
    expect(m.fillColor).toBe(GREEN);
    expect(m.lights).toEqual({ left: BLUE, right: undefined });
  });

  it('boxes a 64 px sprite (inset 12) on its 2x2 cells', () => {
    const m = selectionMarker({
      centre: { x: 100, y: 100 },
      size: 64,
      inset: 12,
      health: 0.3,
      mind: 'berserk',
      veteran: true,
    });
    expect(m).toMatchObject({ x0: 80, y0: 80, x1: 120, y1: 120 });
    // __ftol(38 * 0.3) + 1 = 11 + 1.
    expect(m.fill).toBe(12);
    expect(m.fillColor).toBe(YELLOW);
    expect(m.lights).toEqual({ left: RED, right: WHITE });
  });

  it('truncates the fill and keeps one pixel at no health', () => {
    const at = (health: number) =>
      selectionMarker({
        centre: { x: 0, y: 0 },
        size: 32,
        inset: 6,
        health,
        mind: 'coward',
        veteran: false,
      }).fill;
    expect(at(0.99)).toBe(18);
    expect(at(0.1)).toBe(2);
    expect(at(0)).toBe(1);
  });
});
