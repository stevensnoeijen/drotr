import { describe, expect, it } from 'vitest';

import {
  clampValue,
  dragValue,
  keyValue,
  knobArea,
  pressValue,
  sliderPart,
  type SliderLayout,
} from './slider';

/** The original Options slider: value 0..0x61, 29x12 knob from x 0x21. */
const L: SliderLayout = {
  max: 0x61,
  knob: { x: 0x21, y: 0xc, w: 29, h: 12 },
  track: { x: 0x21, end: 0xae, y: 0xd, h: 10 },
  left: { x: 10, y: 0xd, w: 17, h: 10 },
  right: { x: 0xa7, y: 0xd, w: 17, h: 10 },
  arrowStep: 1,
  pageStep: 5,
};

describe('slider values', () => {
  it('clamps to 0..max in whole steps', () => {
    expect(clampValue(L, -3)).toBe(0);
    expect(clampValue(L, 200)).toBe(0x61);
    expect(clampValue(L, 49.6)).toBe(50);
  });

  it('moves the knob one pixel per step', () => {
    expect(knobArea(L, 0).x).toBe(0x21);
    expect(knobArea(L, 50).x).toBe(0x21 + 50);
  });

  it('steps by 1 on the arrows and by 5 on the track', () => {
    expect(pressValue(L, 50, 'left')).toBe(49);
    expect(pressValue(L, 50, 'right')).toBe(51);
    expect(pressValue(L, 50, 'pageLeft')).toBe(45);
    expect(pressValue(L, 50, 'pageRight')).toBe(55);
    expect(pressValue(L, 50, 'knob')).toBe(50);
  });

  it('stops at the ends', () => {
    expect(pressValue(L, 0, 'left')).toBe(0);
    expect(pressValue(L, 2, 'pageLeft')).toBe(0);
    expect(pressValue(L, 0x61, 'right')).toBe(0x61);
    expect(pressValue(L, 0x5f, 'pageRight')).toBe(0x61);
  });

  it('follows a drag by whole pixels from where it started', () => {
    expect(dragValue(L, 50, 10.4)).toBe(60);
    expect(dragValue(L, 50, -80)).toBe(0);
    expect(dragValue(L, 50, 100)).toBe(0x61);
  });

  it('steps with the arrow keys only', () => {
    expect(keyValue(L, 10, 'ArrowLeft')).toBe(9);
    expect(keyValue(L, 10, 'ArrowRight')).toBe(11);
    expect(keyValue(L, 10, 'Enter')).toBeNull();
  });
});

describe('sliderPart', () => {
  const y = 0xd + 5;
  it('finds the knob, the arrows and the track either side of the knob', () => {
    expect(sliderPart(L, 50, 0x21 + 50 + 3, y)).toBe('knob');
    expect(sliderPart(L, 50, 12, y)).toBe('left');
    expect(sliderPart(L, 50, 0xa7 + 2, y)).toBe('right');
    expect(sliderPart(L, 50, 0x21 + 10, y)).toBe('pageLeft');
    expect(sliderPart(L, 50, 0x21 + 50 + 29 + 2, y)).toBe('pageRight');
  });

  it('puts the knob above the arrows and the arrows above the track', () => {
    // The knob's rows reach one pixel above the track.
    expect(sliderPart(L, 0x61, 0x21 + 0x61 + 2, 0xc)).toBe('knob');
    // The right arrow overlaps the end of the track.
    expect(sliderPart(L, 0, 0xa8, y)).toBe('right');
  });

  it('misses outside the parts', () => {
    expect(sliderPart(L, 50, 0x21 + 10, 0)).toBeNull();
    expect(sliderPart(L, 50, 2, y)).toBeNull();
    expect(sliderPart(L, 50, 0xc0, y)).toBeNull();
  });
});
