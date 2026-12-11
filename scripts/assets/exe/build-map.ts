/**
 * Maps addresses of the English DRACULA.EXE to another language build.
 *
 * The language builds are the same program, compiled with different text
 * and art layouts: the code is identical instruction for instruction, but
 * everything after the first changed table sits at another address. The map
 * lines the two `.text` sections up on the bytes that don't depend on where
 * things are (absolute addresses and relative call/jump targets masked out),
 * and then reads off, for every address the English code uses, the address
 * the other build's code uses at the same spot.
 *
 * Only addresses the code actually refers to are mapped: a table entry the
 * game never reads directly has no counterpart, and asking for it throws.
 */
import { readVa, type PeImage } from './pe';

/** English → other-build addresses. */
export interface BuildMap {
  /** The other build's address of the English instruction at `va`. */
  code(va: number): number;
  /** The other build's address of the English data the code refers to as `va`. */
  data(va: number): number;
}

/** Thrown when an address can't be mapped to the other build. */
export class BuildMapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BuildMapError';
  }
}

/** The map of a build onto itself. */
export const IDENTITY_MAP: BuildMap = { code: (va) => va, data: (va) => va };

/** Bytes on each side of an address that must match for two sites to line up. */
const WINDOW = 16;
/** How far apart (in bytes) the same code may sit in the two builds. */
const MAX_SHIFT = 0x800;
/** How far a site may stray from the shift of the nearest unambiguous one. */
const MAX_DRIFT = 0x40;
const ADDRESS_MASK = 0xaa;
const BRANCH_MASK = 0xbb;

interface Code {
  va: number;
  /** The section's bytes with addresses and branch targets masked. */
  masked: Uint8Array;
  /** Offsets (into the section) of dwords that are absolute addresses, with their value. */
  refs: [number, number][];
}

const hex = (n: number) => `0x${n.toString(16)}`;

function textSection(image: PeImage): Code {
  const section = image.sections.find((s) => s.name === '.text');
  if (!section) throw new BuildMapError('no .text section');
  const va = image.imageBase + section.virtualAddress;
  const bytes = readVa(image, va, section.sizeOfRawData);
  const top = Math.max(
    ...image.sections.map(
      (s) =>
        image.imageBase +
        s.virtualAddress +
        Math.max(s.virtualSize, s.sizeOfRawData)
    )
  );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const masked = Uint8Array.from(bytes);
  const refs: [number, number][] = [];
  for (let i = 0; i + 4 <= bytes.length; i++) {
    const v = view.getUint32(i, true);
    if (v >= image.imageBase + 0x1000 && v < top) refs.push([i, v]);
  }
  for (const [i] of refs) masked.fill(ADDRESS_MASK, i, i + 4);
  for (let i = 0; i + 5 <= bytes.length; i++) {
    const op = bytes[i];
    if (op === 0xe8 || op === 0xe9) masked.fill(BRANCH_MASK, i + 1, i + 5);
    else if (op === 0x0f && bytes[i + 1] >= 0x80 && bytes[i + 1] <= 0x8f) {
      masked.fill(BRANCH_MASK, i + 2, i + 6);
    }
  }
  return { va, masked, refs };
}

const windowKey = (code: Code, i: number) =>
  i < WINDOW || i + 4 + WINDOW > code.masked.length
    ? undefined
    : String.fromCharCode(...code.masked.subarray(i - WINDOW, i + 4 + WINDOW));

/** Lines `other` up against `primary` (the English build). */
export function mapBuilds(primary: PeImage, other: PeImage): BuildMap {
  const a = textSection(primary);
  const b = textSection(other);

  const sites = new Map<string, [number, number][]>();
  for (const [i, v] of b.refs) {
    const key = windowKey(b, i);
    if (key === undefined) continue;
    const list = sites.get(key);
    if (list) list.push([i, v]);
    else sites.set(key, [[i, v]]);
  }
  const candidates = (i: number) => {
    const key = windowKey(a, i);
    return key === undefined ? [] : (sites.get(key) ?? []);
  };

  // Sites whose surroundings occur once nearby pin down the shift between the builds.
  const anchors: [number, number][] = [];
  for (const [i] of a.refs) {
    const near = candidates(i).filter(([j]) => Math.abs(j - i) < MAX_SHIFT);
    if (near.length === 1) anchors.push([i, near[0][0] - i]);
  }
  if (!anchors.length) throw new BuildMapError('the two builds share no code');
  anchors.sort((x, y) => x[0] - y[0]);
  /** Index of the last anchor at or before `i` (0 if none). */
  const anchorAt = (i: number) => {
    let lo = 0;
    let hi = anchors.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (anchors[mid][0] <= i) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  const shiftAt = (i: number) => anchors[anchorAt(i)][1];

  /** The shift at `i` if the anchors on both sides agree on it (the code between lines up). */
  const steadyShift = (i: number) => {
    const k = anchorAt(i);
    const before = anchors[k];
    const after = anchors[k + 1];
    return before[0] <= i &&
      after &&
      before[1] === after[1] &&
      after[0] - before[0] <= MAX_SHIFT
      ? before[1]
      : undefined;
  };
  const otherRefs = new Map(b.refs);

  // Every site: the candidate closest to the local shift; each address takes its most common counterpart.
  const votes = new Map<number, Map<number, number>>();
  for (const [i, v] of a.refs) {
    const shift = shiftAt(i);
    let best: [number, number] | undefined;
    for (const c of candidates(i)) {
      if (!best || Math.abs(c[0] - i - shift) < Math.abs(best[0] - i - shift)) {
        best = c;
      }
    }
    let target: number | undefined;
    if (best && Math.abs(best[0] - i - shift) < MAX_DRIFT) target = best[1];
    else {
      // Its surroundings differ (e.g. other coordinates next to it), but the code around lines up.
      const steady = steadyShift(i);
      if (steady !== undefined) target = otherRefs.get(i + steady);
    }
    if (target === undefined) continue;
    const count = votes.get(v) ?? new Map<number, number>();
    count.set(target, (count.get(target) ?? 0) + 1);
    votes.set(v, count);
  }
  const data = new Map<number, number>();
  for (const [v, count] of votes) {
    data.set(v, [...count].sort((x, y) => y[1] - x[1])[0][0]);
  }

  return {
    code(va) {
      const i = va - a.va;
      if (i < 0 || i >= a.masked.length) {
        throw new BuildMapError(`${hex(va)} is not in the code`);
      }
      // Immediates (the coordinates being looked up) differ between the
      // builds, so the site itself can't be compared; the code around it
      // lines up if the anchors on both sides agree on the shift.
      const shift = steadyShift(i);
      if (shift === undefined) {
        throw new BuildMapError(
          `the code at ${hex(va)} has no counterpart in the other build`
        );
      }
      return b.va + i + shift;
    },
    data(va) {
      const mapped = data.get(va);
      if (mapped === undefined) {
        throw new BuildMapError(
          `${hex(va)} is not an address the code refers to in both builds`
        );
      }
      return mapped;
    },
  };
}
