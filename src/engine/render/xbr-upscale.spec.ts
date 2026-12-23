import { describe, expect, it, vi } from 'vitest';

import { MAX_FACTOR, upscaleFactor, xbrUpscale } from './xbr-upscale';

describe('upscaleFactor', () => {
  it('rounds up to a whole factor between 1 and the largest', () => {
    expect(upscaleFactor(0.8)).toBe(1);
    expect(upscaleFactor(1)).toBe(1);
    expect(upscaleFactor(1.5)).toBe(2);
    expect(upscaleFactor(2)).toBe(2);
    expect(upscaleFactor(2.25)).toBe(3);
    expect(upscaleFactor(9)).toBe(MAX_FACTOR);
  });
});

describe('xbrUpscale', () => {
  it('gives the art back as it is at factor 1 or without WebGL', () => {
    const source = document.createElement('canvas');
    source.width = source.height = 4;
    expect(xbrUpscale(source, 1)).toBe(source);
    const context = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(null);
    expect(xbrUpscale(source, 3)).toBe(source);
    context.mockRestore();
  });
});
