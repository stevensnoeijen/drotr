/**
 * Finds the text strings in a build of `DRACULA.EXE` without knowing any of
 * its addresses, so it works on every language edition.
 *
 * All in-game text is stored NUL-terminated and uncompressed in `.data`.
 * Scanning `.data` for printable runs alone also turns up integers, pointers
 * and padding that happen to look like characters, so a run only counts as a
 * string when something points at its first byte:
 *
 * - **code**: an instruction that takes the address as an immediate
 *   (`push imm32`, `mov reg, imm32`, `mov [mem], imm32`), which is how the
 *   game passes a string literal to a function;
 * - **table**: an aligned dword in `.data` holding the address, which is how
 *   the credits and the help screens list their lines.
 *
 * Section boundaries come from the PE section table, never from fixed file
 * offsets, because those shift between builds.
 */
import { sectionBytes, type PeImage, type PeSection } from '../assets/exe/pe';

/** How the game reaches a string. */
export type StringRef = 'code' | 'table';

/** A string found in a section of the executable. */
export interface ExeString {
  /** Section the string is stored in, e.g. `.data`. */
  section: string;
  /** File offset of its first byte. */
  offset: number;
  /** Virtual address of its first byte. */
  va: number;
  text: string;
  /** What points at it, in a fixed order. */
  refs: StringRef[];
  /**
   * Virtual address of the first pointer-table dword that holds its address.
   * A table line that is not a string (a blank help line points at an empty
   * buffer outside the file) leaves a gap between two slots.
   */
  slot?: number;
}

export interface FindStringsOptions {
  /** TextDecoder label of the build's codepage. Western editions use Windows-1252. */
  encoding?: string;
}

const sectionNamed = (image: PeImage, name: string): PeSection | undefined =>
  image.sections.find((s) => s.name === name);

const u32 = (b: Uint8Array, i: number): number =>
  (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

/**
 * Whether the dword at `i` in `code` is the immediate operand of an
 * instruction that loads or stores a constant address:
 *
 * - `68 imm32` push imm32;
 * - `B8+r imm32` mov r32, imm32;
 * - `C7 /0 imm32` mov r/m32, imm32 with the address as the value written,
 *   for every addressing form the compiler emits: `[reg]`, `[esp]`,
 *   `[reg+disp8]`, `[esp+disp8]`, `[reg+disp32]`, `[esp+disp32]` and
 *   `[disp32]`.
 *
 * `mov [address], imm32` (the address as the *destination*) is deliberately
 * not matched: that writes a variable, it does not reference a string.
 */
export function isImmediateOperand(code: Uint8Array, i: number): boolean {
  const at = (k: number) => (i - k >= 0 ? code[i - k] : -1);
  if (at(1) === 0x68) return true;
  if (at(1) >= 0xb8 && at(1) <= 0xbf) return true;
  // C7 ModRM with reg = 0, by addressing form (mod, rm), immediate last.
  const modrm = (k: number) => at(k + 1) === 0xc7 && (at(k) & 0x38) === 0;
  const m = (k: number) => at(k) >> 6;
  const rm = (k: number) => at(k) & 7;
  // [reg]: C7 0r imm32 (rm not 4 = SIB, not 5 = disp32)
  if (modrm(1) && m(1) === 0 && rm(1) !== 4 && rm(1) !== 5) return true;
  // [esp]: C7 04 24 imm32
  if (modrm(2) && at(2) === 0x04 && at(1) === 0x24) return true;
  // [reg+disp8]: C7 4r d8 imm32
  if (modrm(2) && m(2) === 1 && rm(2) !== 4) return true;
  // [esp+disp8]: C7 44 24 d8 imm32
  if (modrm(3) && at(3) === 0x44 && at(2) === 0x24) return true;
  // [disp32]: C7 05 disp32 imm32
  if (modrm(5) && at(5) === 0x05) return true;
  // [reg+disp32]: C7 8r disp32 imm32
  if (modrm(5) && m(5) === 2 && rm(5) !== 4) return true;
  // [esp+disp32]: C7 84 24 disp32 imm32
  if (modrm(6) && at(6) === 0x84 && at(5) === 0x24) return true;
  return false;
}

/** The addresses inside `[lo, hi)` that code or a pointer table refers to. */
export function referencedAddresses(
  image: PeImage,
  lo: number,
  hi: number,
  slots?: Map<number, number>
): Map<number, Set<StringRef>> {
  const out = new Map<number, Set<StringRef>>();
  const add = (va: number, ref: StringRef) => {
    let s = out.get(va);
    if (!s) out.set(va, (s = new Set()));
    s.add(ref);
  };
  const text = sectionNamed(image, '.text');
  if (text) {
    const code = sectionBytes(image, text);
    for (let i = 1; i + 4 <= code.length; i++) {
      const v = u32(code, i);
      if (v >= lo && v < hi && isImmediateOperand(code, i)) add(v, 'code');
    }
  }
  const data = sectionNamed(image, '.data');
  if (data) {
    const bytes = sectionBytes(image, data);
    const slotBase = image.imageBase + data.virtualAddress;
    for (let i = 0; i + 4 <= bytes.length; i += 4) {
      const v = u32(bytes, i);
      if (v >= lo && v < hi) {
        add(v, 'table');
        if (slots && !slots.has(v)) slots.set(v, slotBase + i);
      }
    }
  }
  return out;
}

/**
 * C0 controls other than tab and line breaks, DEL, the C1 range Windows-1252
 * leaves undefined, and the replacement character of an undecodable byte.
 */
const isControl = (code: number): boolean =>
  (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) ||
  (code >= 0x7f && code <= 0x9f) ||
  code === 0xfffd;

/**
 * Whether a decoded run reads as text rather than as the bytes of an integer
 * or a pointer: no control characters, no `ÿÿ` (0xFFFF... fill) and, for
 * runs of up to three characters, only ASCII (a pointer such as 0x0046xxxx
 * decodes to two Latin-1 letters and an `F`).
 */
export function looksLikeText(text: string): boolean {
  if (!text || text.includes('ÿÿ')) return false;
  for (let i = 0; i < text.length; i++) {
    if (isControl(text.charCodeAt(i))) return false;
  }
  if (text.length <= 3 && /[^\x20-\x7e]/.test(text)) return false;
  return true;
}

/**
 * Every referenced string in `.data`, in address order: a NUL-terminated run
 * that something points at (see the file comment) and that reads as text.
 */
export function findExeStrings(
  image: PeImage,
  { encoding = 'windows-1252' }: FindStringsOptions = {}
): ExeString[] {
  const data = sectionNamed(image, '.data');
  if (!data) return [];
  const bytes = sectionBytes(image, data);
  const base = image.imageBase + data.virtualAddress;
  const slots = new Map<number, number>();
  const refs = referencedAddresses(image, base, base + bytes.length, slots);
  const decoder = new TextDecoder(encoding);
  const out: ExeString[] = [];
  for (const va of [...refs.keys()].sort((a, b) => a - b)) {
    const start = va - base;
    const end = bytes.indexOf(0, start);
    if (end <= start) continue;
    const text = decoder.decode(bytes.subarray(start, end));
    if (!looksLikeText(text)) continue;
    const by = refs.get(va)!;
    out.push({
      section: data.name,
      offset: data.pointerToRawData + start,
      va,
      text,
      refs: (['code', 'table'] as const).filter((r) => by.has(r)),
      ...(slots.has(va) && { slot: slots.get(va) }),
    });
  }
  return out;
}
