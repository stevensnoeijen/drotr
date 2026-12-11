/**
 * The PE resource section (`.rsrc`): which resource types a build carries,
 * and the text of its string tables (`RT_STRING`), if it has any.
 *
 * The English and Dutch builds hold only an icon and its group entry, but a
 * localised build could keep its text in a string table instead of `.data`,
 * so the extractor always looks.
 *
 * Layout: a tree of IMAGE_RESOURCE_DIRECTORY nodes (16-byte header, then
 * 8-byte entries: id or name, offset with the high bit set for a
 * subdirectory) three levels deep (type, name, language), whose leaves are
 * IMAGE_RESOURCE_DATA_ENTRY records pointing (by RVA) at the data. A string
 * table block with name id `n` holds strings `(n - 1) * 16 .. n * 16 - 1`,
 * each a UTF-16LE length followed by that many code units; empty slots have
 * length 0.
 */
import { PeError, type PeImage } from '../assets/exe/pe';

/** Standard resource type ids (winuser.h) by name, for the report. */
const TYPE_NAMES: Record<number, string> = {
  1: 'cursor',
  2: 'bitmap',
  3: 'icon',
  4: 'menu',
  5: 'dialog',
  6: 'string',
  9: 'accelerator',
  12: 'group-cursor',
  14: 'group-icon',
  16: 'version',
};
const RT_STRING = 6;
const HIGH_BIT = 0x80000000;

/** One string of a string table. */
export interface ResourceString {
  /** String id, as `LoadString` takes it. */
  id: number;
  /** Language id of the table it is in, e.g. 0x409 for US English. */
  language: number;
  /** File offset of its first code unit. */
  offset: number;
  va: number;
  text: string;
}

export interface Resources {
  /** Resource types present, by name (or `#<id>` for a non-standard one). */
  types: string[];
  strings: ResourceString[];
}

interface Entry {
  id: number;
  /** Offset of the subdirectory or data entry, relative to the section. */
  offset: number;
  directory: boolean;
}

/** The resource types and string tables of `image`. */
export function readResources(image: PeImage): Resources {
  const section = image.sections.find((s) => s.name === '.rsrc');
  if (!section) return { types: [], strings: [] };
  const base = section.pointerToRawData;
  const size = section.sizeOfRawData;
  const view = new DataView(
    image.bytes.buffer,
    image.bytes.byteOffset,
    image.bytes.byteLength
  );
  const at = (offset: number, length: number) => {
    if (offset < 0 || offset + length > size) {
      throw new PeError('Resource directory points past the .rsrc section');
    }
    return base + offset;
  };
  const entries = (offset: number): Entry[] => {
    const named = view.getUint16(at(offset + 12, 2), true);
    const ids = view.getUint16(at(offset + 14, 2), true);
    return Array.from({ length: named + ids }, (_, k) => {
      const e = at(offset + 16 + 8 * k, 8);
      const target = view.getUint32(e + 4, true);
      return {
        id: view.getUint32(e, true),
        offset: target & ~HIGH_BIT,
        directory: (target & HIGH_BIT) !== 0,
      };
    });
  };

  const types: string[] = [];
  const strings: ResourceString[] = [];
  for (const type of entries(0)) {
    const named = (type.id & HIGH_BIT) !== 0;
    types.push(
      named ? 'named' : (TYPE_NAMES[type.id] ?? `#${type.id.toString()}`)
    );
    if (named || type.id !== RT_STRING || !type.directory) continue;
    for (const block of entries(type.offset)) {
      if (!block.directory) continue;
      for (const lang of entries(block.offset)) {
        if (lang.directory) continue;
        const leaf = at(lang.offset, 16);
        const rva = view.getUint32(leaf, true);
        const length = view.getUint32(leaf + 4, true);
        const start = rva - section.virtualAddress;
        let p = at(start, length);
        const end = p + length;
        for (let k = 0; k < 16 && p + 2 <= end; k++) {
          const units = view.getUint16(p, true);
          p += 2;
          if (p + units * 2 > end) {
            throw new PeError('String table entry runs past its block');
          }
          if (units) {
            const text = new TextDecoder('utf-16le').decode(
              image.bytes.subarray(p, p + units * 2)
            );
            strings.push({
              id: (block.id - 1) * 16 + k,
              language: lang.id,
              offset: p,
              va: image.imageBase + section.virtualAddress + (p - base),
              text,
            });
          }
          p += units * 2;
        }
      }
    }
  }
  return { types, strings };
}
