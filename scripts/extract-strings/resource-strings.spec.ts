import { describe, expect, it } from 'vitest';

import { buildPe, FIXTURE_IMAGE_BASE } from '../assets/exe/pe-fixture';
import { parsePe, PeError } from '../assets/exe/pe';
import { readResources } from './resource-strings';

const RSRC_VA = 0x7a4000;
const HIGH = 0x80000000;

/** A little-endian writer over a fixed buffer. */
function writer(size: number) {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  return {
    bytes,
    u16: (at: number, v: number) => view.setUint16(at, v, true),
    u32: (at: number, v: number) => view.setUint32(at, v, true),
  };
}

/**
 * `.rsrc` with an icon type and one string table block (name id 2, so
 * strings 16..31) in language 0x409: slot 0 "Hello", slot 2 "Wör".
 */
function rsrc(blockLength?: number) {
  const w = writer(160);
  const directory = (at: number, entries: [number, number][]) => {
    w.u16(at + 14, entries.length);
    entries.forEach(([id, target], k) => {
      w.u32(at + 16 + 8 * k, id);
      w.u32(at + 20 + 8 * k, target);
    });
  };
  directory(0, [
    [3, 32 | HIGH],
    [6, 32 | HIGH],
  ]);
  directory(32, [[2, 56 | HIGH]]);
  directory(56, [[0x409, 80]]);
  const block = [5, ...'Hello'].concat([0, 3, ...'Wör']);
  const units = block.map((u) => (typeof u === 'number' ? u : u.charCodeAt(0)));
  w.u32(80, RSRC_VA - FIXTURE_IMAGE_BASE + 96);
  w.u32(84, blockLength ?? units.length * 2);
  units.forEach((u, k) => w.u16(96 + 2 * k, u));
  return w.bytes;
}

describe('readResources', () => {
  it('lists the resource types and reads the string table', () => {
    const image = parsePe(
      buildPe([{ name: '.rsrc', va: RSRC_VA, bytes: rsrc() }])
    );
    const { types, strings } = readResources(image);
    expect(types).toEqual(['icon', 'string']);
    expect(strings.map((s) => [s.id, s.language, s.text])).toEqual([
      [16, 0x409, 'Hello'],
      [18, 0x409, 'Wör'],
    ]);
    const hello = strings[0];
    expect(hello.va - FIXTURE_IMAGE_BASE).toBe(
      RSRC_VA - FIXTURE_IMAGE_BASE + 98
    );
    expect(image.bytes[hello.offset]).toBe('H'.charCodeAt(0));
  });

  it('rejects a string that runs past its block', () => {
    const image = parsePe(
      buildPe([{ name: '.rsrc', va: RSRC_VA, bytes: rsrc(6) }])
    );
    expect(() => readResources(image)).toThrow(PeError);
  });

  it('has nothing to say about an image without .rsrc', () => {
    const image = parsePe(
      buildPe([{ name: '.data', va: 0x46a000, bytes: [0] }])
    );
    expect(readResources(image)).toEqual({ types: [], strings: [] });
  });
});
