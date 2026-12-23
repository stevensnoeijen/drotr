import { describe, expect, it } from 'vitest';

import { needsRotate, screenScale, visibleSize } from './screen-scale';

describe('screenScale', () => {
  it('fits the screen to the smaller side, without a minimum', () => {
    expect(screenScale(640, 480)).toBe(1);
    expect(screenScale(1920, 1080)).toBe(2.25);
    expect(screenScale(3840, 2160)).toBe(4.5);
    expect(screenScale(844, 390)).toBeCloseTo(0.8125);
    expect(screenScale(390, 844)).toBeCloseTo(0.609, 3);
  });
});

describe('needsRotate', () => {
  it('asks a phone in portrait to turn', () => {
    expect(needsRotate(390, 844)).toBe(true);
  });
  it('lets a phone in landscape play', () => {
    expect(needsRotate(844, 390)).toBe(false);
  });
  it('lets a tablet in portrait play', () => {
    expect(needsRotate(768, 1024)).toBe(false);
  });
  it('never gates a landscape or desktop window, however small', () => {
    expect(needsRotate(500, 300)).toBe(false);
    expect(needsRotate(1920, 1080)).toBe(false);
  });
  it('switches at the usable scale in portrait', () => {
    expect(needsRotate(479, 600)).toBe(true);
    expect(needsRotate(480, 600)).toBe(false);
  });
});

describe('visibleSize', () => {
  it('prefers the visual viewport', () => {
    expect(
      visibleSize({ w: 852, h: 393 }, { width: 852, height: 340 }),
    ).toEqual({ w: 852, h: 340 });
  });
  it('falls back to the inner size', () => {
    expect(visibleSize({ w: 852, h: 393 }, null)).toEqual({ w: 852, h: 393 });
    expect(visibleSize({ w: 852, h: 393 })).toEqual({ w: 852, h: 393 });
  });
});
