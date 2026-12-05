import { describe, expect, it } from 'vitest';

import { buildPe, le32 } from '../assets/exe/pe-fixture';
import { parsePe } from '../assets/exe/pe';
import {
  findExeStrings,
  isImmediateOperand,
  looksLikeText,
} from './exe-strings';

const TEXT_VA = 0x401000;
const DATA_VA = 0x46a000;

/** `.data` with each string NUL-terminated and padded to 16 bytes, and where each starts. */
function dataWith(texts: (string | number[])[]): {
  bytes: number[];
  va: (i: number) => number;
} {
  const bytes: number[] = [];
  const starts: number[] = [];
  texts.forEach((t) => {
    const raw = typeof t === 'string' ? [...t].map((c) => c.charCodeAt(0)) : t;
    starts.push(bytes.length);
    bytes.push(...raw, 0);
    while (bytes.length % 16) bytes.push(0);
  });
  return { bytes, va: (i) => DATA_VA + starts[i] };
}

describe('findExeStrings', () => {
  // prettier-ignore
  const texts = [
    'Pushed',              // 0: push imm32
    'Moved',               // 1: mov eax, imm32
    'Stored on the stack', // 2: mov [ebp-8], imm32
    'Stored at esp+4',     // 3: mov [esp+4], imm32
    'Stored at esp',       // 4: mov [esp], imm32
    'Stored in a global',  // 5: mov [disp32], imm32
    'A variable',          // 6: mov [addr], 0 (the address is written to, not passed)
    'Read as a dword',     // 7: mov eax, [addr]
    'Stored at eax+disp32',// 8
    'Stored at esp+disp32',// 9
    'Stored at [eax]',     // 10
    'In a pointer table',  // 11
    'Nobody points here',  // 12
    [0x45, 0x72, 0x69, 0x6b, 0x20, 0x4d, 0xf6, 0x6c, 0x6c, 0x65, 0x72], // 13: "Erik Möller", Windows-1252
    [0xb0, 0x57, 0x46],    // 14: "°WF", a pointer's bytes
    'pooled suffix',       // 15: referenced in the middle, see below
    [0x4b, 0x6f, 0xe8, 0x6b, 0x61], // 16: "Koèka" in Windows-1252, "Kočka" in Windows-1250
  ];
  const data = dataWith(texts);
  const va = data.va;
  // prettier-ignore
  const code = [
    0x68, ...le32(va(0)),
    0xb8, ...le32(va(1)),
    0xc7, 0x45, 0xf8, ...le32(va(2)),
    0xc7, 0x44, 0x24, 0x04, ...le32(va(3)),
    0xc7, 0x04, 0x24, ...le32(va(4)),
    0xc7, 0x05, ...le32(0x7a0000), ...le32(va(5)),
    0xc7, 0x05, ...le32(va(6)), ...le32(0),
    0xa1, ...le32(va(7)),
    0xc7, 0x80, ...le32(0x100), ...le32(va(8)),
    0xc7, 0x84, 0x24, ...le32(0x100), ...le32(va(9)),
    0xc7, 0x00, ...le32(va(10)),
    0x68, ...le32(va(13)),
    0x68, ...le32(va(14)),
    0x68, ...le32(va(15) + 7),
    0x68, ...le32(va(16)),
    0xc3,
  ];
  const table = [...le32(va(11)), ...le32(0), ...le32(va(1))];
  const image = parsePe(
    buildPe([
      { name: '.text', va: TEXT_VA, bytes: code },
      { name: '.data', va: DATA_VA, bytes: [...data.bytes, ...table] },
    ])
  );
  const found = findExeStrings(image);
  const byText = new Map(found.map((s) => [s.text, s]));

  it('finds the strings code passes as an immediate, in every addressing form', () => {
    for (const i of [0, 2, 3, 4, 5, 8, 9, 10]) {
      expect(byText.get(texts[i] as string)?.refs).toEqual(['code']);
    }
  });

  it('skips addresses the code writes to or reads from', () => {
    expect(byText.has('A variable')).toBe(false);
    expect(byText.has('Read as a dword')).toBe(false);
  });

  it('finds the strings a pointer table in .data lists, and says when both point at one', () => {
    expect(byText.get('In a pointer table')?.refs).toEqual(['table']);
    expect(byText.get('Moved')?.refs).toEqual(['code', 'table']);
  });

  it('leaves out what nothing points at and what reads as a pointer', () => {
    expect(byText.has('Nobody points here')).toBe(false);
    expect(byText.has('°WF')).toBe(false);
  });

  it('decodes Windows-1252 and keeps a string that starts inside another', () => {
    expect(byText.has('Erik Möller')).toBe(true);
    expect(byText.has('suffix')).toBe(true);
  });

  it('records the address and file offset of each string, in address order', () => {
    const pushed = byText.get('Pushed')!;
    expect(pushed.va).toBe(va(0));
    expect(pushed.section).toBe('.data');
    expect(image.bytes[pushed.offset]).toBe('P'.charCodeAt(0));
    expect(found.map((s) => s.va)).toEqual(
      [...found.map((s) => s.va)].sort((a, b) => a - b)
    );
  });

  it('decodes another codepage when asked', () => {
    expect(byText.has('Koèka')).toBe(true);
    const cz = findExeStrings(image, { encoding: 'windows-1250' });
    expect(cz.map((s) => s.text)).toContain('Kočka');
  });

  it('finds nothing in an image without .data', () => {
    const bare = parsePe(
      buildPe([{ name: '.text', va: TEXT_VA, bytes: [0xc3] }])
    );
    expect(findExeStrings(bare)).toEqual([]);
  });
});

describe('isImmediateOperand', () => {
  it('does not take a ModRM byte with another register field for C7', () => {
    // C7 48 08 imm32 would be "mov [eax+8], imm32" with reg = 1: not a valid C7 /0.
    const code = new Uint8Array([0xc7, 0x48, 0x08, 1, 2, 3, 4]);
    expect(isImmediateOperand(code, 3)).toBe(false);
  });
});

describe('looksLikeText', () => {
  it.each([
    ['Disaster!', true],
    ['!', true],
    ['Erik Möller', true],
    ['Tab\there', true],
    ['', false],
    ['°WF', false],
    ['ÿÿÿÿ', false],
    ['bell\u0007', false],
    ['c1\u0081', false],
  ])('%j -> %s', (text, expected) => {
    expect(looksLikeText(text)).toBe(expected);
  });
});
