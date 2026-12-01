/**
 * Builds small synthetic PE32 images for the extractor tests: the real
 * DRACULA.EXE is original commercial content and is not committed (see
 * docs/ASSETS.md). Everything not explicitly set is zero.
 */

export const FIXTURE_IMAGE_BASE = 0x400000;

export interface FixtureSection {
  name: string;
  /** First VA of the section. */
  va: number;
  bytes: ArrayLike<number>;
}

const PE_OFFSET = 0x80;
const OPTIONAL_HEADER_BYTES = 0xe0;
const FIRST_SECTION_OFFSET = 0x400;

/** A PE32 image holding `sections`, each stored right after the previous one. */
export function buildPe(sections: FixtureSection[]): Uint8Array {
  const size = sections.reduce(
    (n, s) => n + s.bytes.length,
    FIRST_SECTION_OFFSET
  );
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint16(0, 0x5a4d, true); // MZ
  view.setUint32(0x3c, PE_OFFSET, true);
  view.setUint32(PE_OFFSET, 0x00004550, true); // PE\0\0
  const fileHeader = PE_OFFSET + 4;
  view.setUint16(fileHeader, 0x14c, true); // i386
  view.setUint16(fileHeader + 2, sections.length, true);
  view.setUint16(fileHeader + 16, OPTIONAL_HEADER_BYTES, true);
  const optionalHeader = fileHeader + 20;
  view.setUint16(optionalHeader, 0x10b, true); // PE32
  view.setUint32(optionalHeader + 28, FIXTURE_IMAGE_BASE, true);
  let table = optionalHeader + OPTIONAL_HEADER_BYTES;
  let offset = FIRST_SECTION_OFFSET;
  for (const s of sections) {
    bytes.set(
      [...s.name].map((c) => c.charCodeAt(0)),
      table
    );
    view.setUint32(table + 8, s.bytes.length, true);
    view.setUint32(table + 12, s.va - FIXTURE_IMAGE_BASE, true);
    view.setUint32(table + 16, s.bytes.length, true);
    view.setUint32(table + 20, offset, true);
    bytes.set(Array.from(s.bytes), offset);
    offset += s.bytes.length;
    table += 40;
  }
  return bytes;
}

/** Little-endian bytes of a 32-bit value. */
export const le32 = (v: number): number[] => [
  v & 0xff,
  (v >>> 8) & 0xff,
  (v >>> 16) & 0xff,
  (v >>> 24) & 0xff,
];
