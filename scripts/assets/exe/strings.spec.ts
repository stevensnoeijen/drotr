import { describe, expect, it } from 'vitest';

import { buildPe } from './pe-fixture';
import { parsePe } from './pe';
import { stringsIn } from './strings';

const DATA_VA = 0x46a000;
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe('stringsIn', () => {
  // prettier-ignore
  const data = [
    ...ascii('xit help.'), 0, // starts before the range
    ...ascii('Click on a soldier.'), 0,
    ...ascii('abc'), 0, // too short
    ...ascii('no terminator'), 0x01,
    ...ascii('Long string ending past the range'), 0,
  ];
  const image = parsePe(buildPe([{ name: '.data', va: DATA_VA, bytes: data }]));
  const from = DATA_VA + 4;
  const to = DATA_VA + data.length - 20;

  it('keeps NUL-terminated printable runs of at least four that start in the range', () => {
    expect(stringsIn(image, from, to).map((s) => s.text)).toEqual([
      'Click on a soldier.',
      'Long string ending past the range',
    ]);
  });

  it('reports where each string starts', () => {
    expect(stringsIn(image, from, to)[0].va).toBe(DATA_VA + 10);
  });

  it('finds nothing outside every section', () => {
    expect(stringsIn(image, 0x900000, 0x900100)).toEqual([]);
  });
});
