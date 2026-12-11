import { describe, expect, it } from 'vitest';

import { BuildMapError, IDENTITY_MAP, mapBuilds } from './build-map';
import { parsePe } from './pe';
import { buildPe, le32 } from './pe-fixture';

const TEXT = 0x401000;
const DATA = 0x402000;

/**
 * A run of functions that each push a few constants and a data address,
 * then call the next: distinct enough for every site to line up.
 */
function code(dataShift: number, padding: number, menuX: number): number[] {
  const bytes: number[] = Array.from({ length: padding }, () => 0x90);
  for (let f = 0; f < 40; f++) {
    bytes.push(0x6a, f, 0x68, ...le32(0x100 + f * 7));
    bytes.push(0x68, ...le32(DATA + f * 0x10 + (f >= 20 ? dataShift : 0)));
    if (f === 25) bytes.push(0x68, ...le32(menuX)); // the immediate looked up
    bytes.push(0xe8, ...le32(0x1234 + f), 0x83, 0xc4, 0x0c);
  }
  return bytes;
}

const pe = (dataShift: number, padding: number, menuX: number) =>
  parsePe(
    buildPe([
      { name: '.text', va: TEXT, bytes: code(dataShift, padding, menuX) },
      { name: '.data', va: DATA, bytes: new Uint8Array(0x800) },
    ])
  );

describe('mapBuilds', () => {
  const english = pe(0, 0, 0x13b);
  const other = pe(0x40, 6, 0x190);
  const map = mapBuilds(english, other);

  it('maps the data the code refers to, including what moved', () => {
    expect(map.data(DATA + 0x10)).toBe(DATA + 0x10);
    expect(map.data(DATA + 30 * 0x10)).toBe(DATA + 30 * 0x10 + 0x40);
  });

  it('maps code across a shift, so differing immediates can be read', () => {
    const site = (bytes: number[]) =>
      bytes.findIndex(
        (_, i) =>
          bytes[i] === 0x68 &&
          [0x3b, 0x90].includes(bytes[i + 1]) &&
          bytes[i + 2] === 0x01
      ) + 1;
    const englishSite = TEXT + site(code(0, 0, 0x13b));
    expect(map.code(englishSite)).toBe(TEXT + site(code(0x40, 6, 0x190)));
  });

  it('refuses an address the code never refers to', () => {
    expect(() => map.data(DATA + 8)).toThrow(BuildMapError);
  });

  it('is the identity for the build itself', () => {
    expect(IDENTITY_MAP.data(DATA)).toBe(DATA);
    expect(mapBuilds(english, english).data(DATA + 0x10)).toBe(DATA + 0x10);
  });
});
