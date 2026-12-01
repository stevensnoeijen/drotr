import { sectionAt, sectionBytes, type PeImage } from './pe';

/** A string found in the executable's data. */
export interface ExeString {
  va: number;
  text: string;
}

/** Shortest run of printable characters counted as a string. */
const MIN_LENGTH = 4;
const printable = (b: number) => b >= 0x20 && b < 0x7f;

/**
 * The NUL-terminated runs of at least four printable ASCII characters whose
 * first byte lies in [fromVa, toVa). The whole section is scanned, so a
 * string that starts in the range keeps its full text even when it ends
 * past `toVa`, and one that starts before the range is left out.
 */
export function stringsIn(
  image: PeImage,
  fromVa: number,
  toVa: number
): ExeString[] {
  const section = sectionAt(image, fromVa);
  if (!section) return [];
  const data = sectionBytes(image, section);
  const out: ExeString[] = [];
  for (let i = 0; i < data.length;) {
    let j = i;
    while (j < data.length && printable(data[j])) j++;
    const va = section.va + i;
    if (j - i >= MIN_LENGTH && data[j] === 0 && va >= fromVa && va < toVa) {
      out.push({ va, text: String.fromCharCode(...data.subarray(i, j)) });
    }
    i = Math.max(j, i + 1);
  }
  return out;
}
