import { describe, expect, it } from 'vitest';

import { le32 } from './pe-fixture';
import {
  decodeInstruction,
  functionConstants,
  literalMap,
  X86DecodeError,
} from './x86';

const VA = 0x401000;
const sweep = (bytes: number[]) =>
  functionConstants(new Uint8Array(bytes), VA, VA, VA + bytes.length);

describe('decodeInstruction', () => {
  const length = (bytes: number[]) =>
    decodeInstruction(new Uint8Array(bytes), 0, VA).length;

  // prettier-ignore
  it('sizes the instructions of the literal initialisers', () => {
    expect(length([0xc7, 0x05, ...le32(0x7a1150), ...le32(0x1040)])).toBe(10); // mov [disp32], imm32
    expect(length([0x89, 0x3d, ...le32(0x5e796c)])).toBe(6); // mov [disp32], edi
    expect(length([0xa3, ...le32(0x7a1154)])).toBe(5); // mov [moffs], eax
    expect(length([0xbf, ...le32(0x70)])).toBe(5); // mov edi, imm32
    expect(length([0x33, 0xc0])).toBe(2); // xor eax, eax
    expect(length([0x6a, 0x01])).toBe(2); // push imm8
    expect(length([0x68, ...le32(0x21b)])).toBe(5); // push imm32
    expect(length([0xe8, ...le32(0)])).toBe(5); // call rel32
    expect(length([0x83, 0xc4, 0x14])).toBe(3); // add esp, 0x14
  });

  // prettier-ignore
  it('sizes ModRM, SIB and displacement forms', () => {
    expect(length([0x8d, 0x58, 0x0e])).toBe(3); // lea ebx, [eax+0xe]
    expect(length([0x8b, 0x04, 0x85, ...le32(0x46ffc8)])).toBe(7); // mov eax, [eax*4+disp32]
    expect(length([0xc7, 0x80, ...le32(0x10), ...le32(1)])).toBe(10); // mov [eax+disp32], imm32
    expect(length([0x66, 0xc7, 0x05, ...le32(0x10), 0x34, 0x12])).toBe(9); // mov word [disp32], imm16
    expect(length([0xf7, 0xc1, ...le32(1)])).toBe(6); // test ecx, imm32
    expect(length([0xf7, 0xd8])).toBe(2); // neg eax
    expect(length([0x0f, 0x8c, ...le32(0)])).toBe(6); // jl rel32
    expect(length([0x0f, 0xb6, 0xc0])).toBe(3); // movzx eax, al
    expect(length([0xd9, 0x05, ...le32(0)])).toBe(6); // fld dword [disp32]
  });

  it('rejects an instruction cut off by the end of the code', () => {
    expect(() => decodeInstruction(new Uint8Array([0x68, 1]), 0, VA)).toThrow(
      X86DecodeError
    );
  });
});

describe('functionConstants', () => {
  it('collects immediate stores and stores of registers holding constants', () => {
    // prettier-ignore
    const { stores } = sweep([
      0xc7, 0x05, ...le32(0x7a0f60), ...le32(6), // mov [0x7a0f60], 6
      0xbf, ...le32(0x70), // mov edi, 0x70
      0x89, 0x3d, ...le32(0x5e796c), // mov [0x5e796c], edi
      0x33, 0xc0, // xor eax, eax
      0xa3, ...le32(0x5e774c), // mov [0x5e774c], eax
      0x8b, 0xcf, // mov ecx, edi
      0x89, 0x0d, ...le32(0x5e7750), // mov [0x5e7750], ecx
    ]);
    expect(stores.map((s) => [s.address, s.value])).toEqual([
      [0x7a0f60, 6],
      [0x5e796c, 0x70],
      [0x5e774c, 0],
      [0x5e7750, 0x70],
    ]);
  });

  it('forgets a register once something else writes it', () => {
    // prettier-ignore
    const { stores } = sweep([
      0xbf, ...le32(0x70), // mov edi, 0x70
      0x47, // inc edi
      0x89, 0x3d, ...le32(0x5e796c), // mov [..], edi: unknown, skipped
      0xb8, ...le32(5), // mov eax, 5
      0xe8, ...le32(0), // call: clobbers eax
      0xa3, ...le32(0x5e774c), // mov [..], eax: unknown, skipped
    ]);
    expect(stores).toEqual([]);
  });

  it('computes addresses from known base registers', () => {
    // prettier-ignore
    const { stores } = sweep([
      0xb8, ...le32(0x1000), // mov eax, 0x1000
      0xc7, 0x80, ...le32(0x10), ...le32(9), // mov [eax+0x10], 9
      0x8b, 0xd9, // mov ebx, ecx (unknown)
      0xc7, 0x83, ...le32(0x10), ...le32(9), // mov [ebx+0x10], 9: unknown address
    ]);
    expect(stores.map((s) => [s.address, s.value])).toEqual([[0x1010, 9]]);
  });

  it('reads call arguments from the pushes, first argument first', () => {
    // prettier-ignore
    const { calls } = sweep([
      0x33, 0xdb, // xor ebx, ebx
      0x68, ...le32(0x21b), // push 0x21b
      0x6a, 0x67, // push 0x67
      0x53, // push ebx (0)
      0x6a, 0xff, // push -1
      0xb9, ...le32(0x6f0fd8), // mov ecx, this
      0xe8, ...le32(0x10), // call +0x10
      0x83, 0xc4, 0x10, // add esp, 16 (caller cleans up)
      0x6a, 0x05, // push 5
      0xe8, ...le32(0), // call
    ]);
    const callEnd = VA + 2 + 5 + 2 + 1 + 2 + 5 + 5;
    expect(calls[0]).toEqual({
      va: callEnd - 5,
      target: callEnd + 0x10,
      args: [-1, 0, 0x67, 0x21b],
    });
    expect(calls[1].args).toEqual([5]);
  });

  it('lets a later store to the same address win', () => {
    // prettier-ignore
    const constants = sweep([
      0xc7, 0x05, ...le32(0x100), ...le32(1),
      0xc7, 0x05, ...le32(0x100), ...le32(2),
    ]);
    expect(literalMap(constants).get(0x100)).toBe(2);
  });
});
