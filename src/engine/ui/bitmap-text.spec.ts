import { describe, expect, it } from 'vitest';

import { hardenPixels, hexRgb, wrapText } from './bitmap-text';

describe('wrapText', () => {
  const measure = (t: string) => t.length * 5;
  it('breaks greedily between words at the width', () => {
    expect(wrapText('aaa bbb ccc dd', 41, measure)).toEqual([
      'aaa bbb',
      'ccc dd',
    ]);
  });

  it('keeps paragraphs and a word longer than the width on its own line', () => {
    expect(wrapText('a\nverylongword b', 20, measure)).toEqual([
      'a',
      'verylongword',
      'b',
    ]);
  });
});

describe('hardenPixels', () => {
  it('makes covered pixels opaque in the colour and the rest transparent', () => {
    const d = new Uint8ClampedArray([9, 9, 9, 200, 9, 9, 9, 47, 9, 9, 9, 48]);
    hardenPixels(d, [1, 2, 3], 48);
    expect([...d]).toEqual([1, 2, 3, 255, 1, 2, 3, 0, 1, 2, 3, 255]);
  });
});

describe('hexRgb', () => {
  it('reads #rrggbb', () => {
    expect(hexRgb('#3a2410')).toEqual([0x3a, 0x24, 0x10]);
  });
});
