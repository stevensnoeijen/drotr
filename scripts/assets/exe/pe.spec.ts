import { describe, expect, it } from 'vitest';

import { buildPe, FIXTURE_IMAGE_BASE, le32 } from './pe-fixture';
import {
  parsePe,
  PeError,
  readCString,
  readI32,
  readU8,
  readVa,
  sectionAt,
  vaToFileOffset,
} from './pe';

const DATA_VA = 0x46a000;
const data = new Uint8Array(0x100);
data.set(le32(-5 >>> 0), 0x10);
data.set([0x48, 0xe9, 0x6c, 0x6c, 0x6f, 0], 0x20); // "Héllo" in Windows-1252
const exe = () =>
  buildPe([
    { name: '.text', va: 0x401000, bytes: new Uint8Array(0x40) },
    { name: '.data', va: DATA_VA, bytes: data },
  ]);

describe('parsePe', () => {
  it('reads the image base and section table', () => {
    const image = parsePe(exe());
    expect(image.imageBase).toBe(FIXTURE_IMAGE_BASE);
    expect(image.sections.map((s) => [s.name, s.virtualAddress])).toEqual([
      ['.text', 0x1000],
      ['.data', 0x6a000],
    ]);
  });

  it('rejects a buffer without the MZ header', () => {
    expect(() => parsePe(new Uint8Array(256))).toThrow(/MZ/);
  });

  it('rejects a buffer without the PE signature', () => {
    const bytes = exe();
    bytes[0x80] = 0;
    expect(() => parsePe(bytes)).toThrow(PeError);
  });
});

describe('reading by VA', () => {
  const image = parsePe(exe());

  it('maps a VA through its section', () => {
    expect(vaToFileOffset(image, 0x401000)).toBe(0x400);
    expect(vaToFileOffset(image, DATA_VA + 0x10)).toBe(0x440 + 0x10);
    expect(sectionAt(image, DATA_VA + 4)?.name).toBe('.data');
  });

  it('rejects a range outside the stored section bytes', () => {
    expect(() => vaToFileOffset(image, 0x500000)).toThrow(PeError);
    expect(() => vaToFileOffset(image, DATA_VA + 0xff, 2)).toThrow(
      /not stored/
    );
  });

  it('reads bytes, signed dwords and Windows-1252 strings', () => {
    expect(readVa(image, DATA_VA + 0x20, 1)).toEqual(new Uint8Array([0x48]));
    expect(readU8(image, DATA_VA + 0x21)).toBe(0xe9);
    expect(readI32(image, DATA_VA + 0x10)).toBe(-5);
    expect(readCString(image, DATA_VA + 0x20)).toBe('Héllo');
  });
});
