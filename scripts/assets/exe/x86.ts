/**
 * Just enough of 32-bit x86 to read the constants a function writes and
 * passes: a length decoder for a linear sweep over one function's bytes,
 * plus tracking of registers that hold known constants.
 *
 * The original game fills most of its tables with "literal initialiser"
 * functions (long runs of `mov [address], value`) and sets other things up
 * through calls with constant arguments. Reading those straight from the
 * machine code keeps the asset pipeline independent of any decompiler.
 *
 * Register tracking is deliberately simple: a register is known after
 * `mov reg, imm32`, `xor/sub reg, reg` or a copy from a known register, and
 * forgotten as soon as anything else may write it. A call clobbers eax, ecx
 * and edx (the caller-saved registers of the Windows calling conventions).
 * A linear sweep ignores branches, which is exact for straight-line
 * initialisers; callers check the result against what they expect.
 */

/** Register numbers in ModRM order. */
export const Reg = {
  eax: 0,
  ecx: 1,
  edx: 2,
  ebx: 3,
  esp: 4,
  ebp: 5,
  esi: 6,
  edi: 7,
} as const;

/** A decoded instruction: its size and the operand fields the analysis reads. */
export interface Instruction {
  va: number;
  length: number;
  /** Primary opcode byte; two-byte opcodes are `0x0f00 | second byte`. */
  opcode: number;
  /** Operand-size prefix (0x66) present: 16-bit operands. */
  opsize16: boolean;
  modrm?: { mod: number; reg: number; rm: number };
  sib?: { scale: number; index: number; base: number };
  /** Memory displacement or `moffs` address. */
  disp?: number;
  /** First immediate, sign-extended from imm8 where the instruction does so. */
  imm?: number;
}

/** Thrown for bytes the decoder does not understand. */
export class X86DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'X86DecodeError';
  }
}

const PREFIXES = new Set([
  0xf0, 0xf2, 0xf3, 0x2e, 0x36, 0x3e, 0x26, 0x64, 0x65, 0x66, 0x67,
]);

/** One-byte opcodes that take a ModRM byte. */
function hasModrm1(op: number): boolean {
  if (op < 0x40) return (op & 7) < 4; // ALU r/m forms
  return (
    op === 0x62 ||
    op === 0x63 ||
    op === 0x69 ||
    op === 0x6b ||
    (op >= 0x80 && op <= 0x8f) ||
    op === 0xc0 ||
    op === 0xc1 ||
    op === 0xc4 ||
    op === 0xc5 ||
    op === 0xc6 ||
    op === 0xc7 ||
    (op >= 0xd0 && op <= 0xd3) ||
    (op >= 0xd8 && op <= 0xdf) ||
    op === 0xf6 ||
    op === 0xf7 ||
    op === 0xfe ||
    op === 0xff
  );
}

/** Immediate size in bytes of a one-byte opcode (`z` = 4, or 2 with 0x66). */
function immSize1(op: number, z: number, modrmReg: number): number {
  if (op < 0x40) {
    if ((op & 7) === 4) return 1;
    if ((op & 7) === 5) return z;
    return 0;
  }
  if (op === 0x68 || op === 0x69 || op === 0x81 || op === 0xc7 || op === 0xa9)
    return z;
  if ((op >= 0xb8 && op <= 0xbf) || op === 0xe8 || op === 0xe9) return z;
  if (
    op === 0x6a ||
    op === 0x6b ||
    op === 0x80 ||
    op === 0x82 ||
    op === 0x83 ||
    op === 0xa8 ||
    (op >= 0x70 && op <= 0x7f) ||
    (op >= 0xb0 && op <= 0xb7) ||
    op === 0xc0 ||
    op === 0xc1 ||
    op === 0xc6 ||
    op === 0xcd ||
    op === 0xd4 ||
    op === 0xd5 ||
    (op >= 0xe0 && op <= 0xe7) ||
    op === 0xeb
  )
    return 1;
  if (op === 0xc2 || op === 0xca) return 2;
  if (op === 0xc8) return 3;
  if (op === 0x9a || op === 0xea) return z + 2;
  if (op === 0xf6) return modrmReg < 2 ? 1 : 0;
  if (op === 0xf7) return modrmReg < 2 ? z : 0;
  return 0;
}

/** Two-byte (0x0f xx) opcodes without a ModRM byte. */
function noModrm2(op: number): boolean {
  return (
    op === 0x05 ||
    op === 0x06 ||
    op === 0x07 ||
    op === 0x08 ||
    op === 0x09 ||
    op === 0x0b ||
    (op >= 0x30 && op <= 0x37) ||
    op === 0x77 ||
    (op >= 0x80 && op <= 0x8f) ||
    op === 0xa0 ||
    op === 0xa1 ||
    op === 0xa2 ||
    op === 0xa8 ||
    op === 0xa9 ||
    op === 0xaa ||
    (op >= 0xc8 && op <= 0xcf)
  );
}

function immSize2(op: number, z: number): number {
  if (op >= 0x80 && op <= 0x8f) return z;
  if (
    (op >= 0x70 && op <= 0x73) ||
    op === 0xa4 ||
    op === 0xac ||
    op === 0xba ||
    (op >= 0xc2 && op <= 0xc6)
  )
    return 1;
  return 0;
}

/** Decodes the instruction at `offset` of `code`, which starts at `baseVa`. */
export function decodeInstruction(
  code: Uint8Array,
  offset: number,
  baseVa: number
): Instruction {
  const view = new DataView(code.buffer, code.byteOffset, code.byteLength);
  let p = offset;
  const need = (n: number) => {
    if (p + n > code.length) {
      throw new X86DecodeError(
        `instruction at 0x${(baseVa + offset).toString(16)} runs past the code`
      );
    }
  };
  let opsize16 = false;
  let addr16 = false;
  need(1);
  while (PREFIXES.has(code[p])) {
    if (code[p] === 0x66) opsize16 = true;
    if (code[p] === 0x67) addr16 = true;
    p++;
    need(1);
  }
  let opcode = code[p++];
  let twoByte = false;
  if (opcode === 0x0f) {
    need(1);
    twoByte = true;
    opcode = 0x0f00 | code[p++];
    const second = opcode & 0xff;
    if (second === 0x38 || second === 0x3a) {
      throw new X86DecodeError(
        `three-byte opcode at 0x${(baseVa + offset).toString(16)}`
      );
    }
  }
  const z = opsize16 ? 2 : 4;
  const insn: Instruction = {
    va: baseVa + offset,
    length: 0,
    opcode,
    opsize16,
  };

  const withModrm = twoByte ? !noModrm2(opcode & 0xff) : hasModrm1(opcode);
  if (withModrm) {
    need(1);
    const m = code[p++];
    const modrm = { mod: m >> 6, reg: (m >> 3) & 7, rm: m & 7 };
    insn.modrm = modrm;
    if (modrm.mod !== 3) {
      if (addr16) {
        if (modrm.mod === 0 && modrm.rm === 6) {
          need(2);
          insn.disp = view.getUint16(p, true);
          p += 2;
        } else if (modrm.mod === 1) {
          need(1);
          insn.disp = view.getInt8(p++);
        } else if (modrm.mod === 2) {
          need(2);
          insn.disp = view.getInt16(p, true);
          p += 2;
        }
      } else {
        let base = modrm.rm;
        if (modrm.rm === 4) {
          need(1);
          const s = code[p++];
          insn.sib = { scale: 1 << (s >> 6), index: (s >> 3) & 7, base: s & 7 };
          base = s & 7;
        }
        if (modrm.mod === 0 && base === 5) {
          need(4);
          insn.disp = view.getInt32(p, true);
          p += 4;
        } else if (modrm.mod === 1) {
          need(1);
          insn.disp = view.getInt8(p++);
        } else if (modrm.mod === 2) {
          need(4);
          insn.disp = view.getInt32(p, true);
          p += 4;
        }
      }
    }
  }

  if (!twoByte && opcode >= 0xa0 && opcode <= 0xa3) {
    const n = addr16 ? 2 : 4; // moffs
    need(n);
    insn.disp = n === 2 ? view.getUint16(p, true) : view.getUint32(p, true);
    p += n;
  }

  const size = twoByte
    ? immSize2(opcode & 0xff, z)
    : immSize1(opcode, z, insn.modrm?.reg ?? 0);
  if (size) {
    need(size);
    if (size === 1) insn.imm = view.getInt8(p);
    else if (size === 2) insn.imm = view.getInt16(p, true);
    else insn.imm = view.getInt32(p, true);
    p += size;
  }
  insn.length = p - offset;
  return insn;
}

/** A `mov dword [address], value` whose address and value are both known. */
export interface LiteralStore {
  va: number;
  address: number;
  value: number;
}

/** A direct call; `args[0]` is the last value pushed before it (the first argument). */
export interface CallSite {
  va: number;
  target: number;
  /** Everything still pushed, most recent first; unknown values are undefined. */
  args: (number | undefined)[];
}

/** What a function does with constants. */
export interface FunctionConstants {
  /** Dword stores to known addresses, in code order. */
  stores: LiteralStore[];
  calls: CallSite[];
}

/** Registers each one-byte opcode may write, beyond what `track` models exactly. */
function clobbered(insn: Instruction): number[] | 'all' {
  const op = insn.opcode;
  const m = insn.modrm;
  const rmReg = m && m.mod === 3 ? [m.rm] : [];
  if (op < 0x40 && (op & 7) < 6) {
    if ((op & 0x38) === 0x38) return []; // cmp
    if ((op & 7) < 4) return op & 2 ? [m!.reg] : rmReg;
    return [Reg.eax];
  }
  if (op >= 0x40 && op <= 0x4f) return [op & 7]; // inc/dec
  if (op >= 0x50 && op <= 0x57) return []; // push
  if (op >= 0x58 && op <= 0x5f) return [op & 7]; // pop
  if (op === 0x68 || op === 0x6a) return [];
  if (op === 0x69 || op === 0x6b) return [m!.reg];
  if (op >= 0x70 && op <= 0x7f) return []; // jcc
  if (op >= 0x80 && op <= 0x83) return m!.reg === 7 ? [] : rmReg;
  if (op === 0x84 || op === 0x85) return []; // test
  if (op === 0x86 || op === 0x87) return [m!.reg, ...rmReg];
  if (op === 0x88 || op === 0x89) return rmReg;
  if (op === 0x8a || op === 0x8b || op === 0x8d) return [m!.reg];
  if (op === 0x8f) return rmReg;
  if (op === 0x90) return [];
  if (op >= 0x91 && op <= 0x97) return [Reg.eax, op & 7];
  if (op === 0x98) return [Reg.eax];
  if (op === 0x99) return [Reg.edx];
  if (op >= 0xa0 && op <= 0xa1) return [Reg.eax];
  if (op >= 0xa2 && op <= 0xa3) return [];
  if (op === 0xa8 || op === 0xa9) return [];
  if (op >= 0xb0 && op <= 0xbf) return [op & 7];
  if (op >= 0xc0 && op <= 0xc1) return rmReg;
  if (op === 0xc2 || op === 0xc3) return [];
  if (op === 0xc6 || op === 0xc7) return rmReg;
  if (op === 0xc9) return [Reg.ebp];
  if (op === 0xcc) return [];
  if (op >= 0xd0 && op <= 0xd3) return rmReg;
  if (op >= 0xd8 && op <= 0xdf)
    return op === 0xdf && m?.mod === 3 && m.reg === 4 ? [Reg.eax] : [];
  if (op === 0xe8) return [Reg.eax, Reg.ecx, Reg.edx];
  if (op === 0xe9 || op === 0xeb) return [];
  if (op === 0xf6 || op === 0xf7) {
    if (m!.reg < 2) return [];
    if (m!.reg < 4) return rmReg;
    return [Reg.eax, Reg.edx];
  }
  if (op === 0xfe) return rmReg;
  if (op === 0xff) {
    if (m!.reg < 2) return rmReg; // inc/dec
    if (m!.reg === 2 || m!.reg === 3) return [Reg.eax, Reg.ecx, Reg.edx]; // call
    if (m!.reg === 6) return []; // push
    return [];
  }
  if (op >= 0x0f80 && op <= 0x0f8f) return []; // jcc rel32
  if ((op >= 0x0f90 && op <= 0x0f9f) || op === 0x0fc0 || op === 0x0fc1)
    return rmReg;
  if (
    (op >= 0x0f40 && op <= 0x0f4f) ||
    op === 0x0faf ||
    (op >= 0x0fb6 && op <= 0x0fb7) ||
    (op >= 0x0fbe && op <= 0x0fbf)
  )
    return [m!.reg];
  return 'all';
}

/**
 * Sweeps the function `[startVa, endVa)` of `code` (which starts at
 * `codeVa`) and collects its constant stores and call arguments.
 */
export function functionConstants(
  code: Uint8Array,
  codeVa: number,
  startVa: number,
  endVa: number
): FunctionConstants {
  const regs: (number | undefined)[] = new Array(8).fill(undefined);
  const stack: (number | undefined)[] = [];
  const stores: LiteralStore[] = [];
  const calls: CallSite[] = [];
  const known = (r: number) => regs[r];
  const address = (insn: Instruction): number | undefined => {
    const m = insn.modrm;
    if (!m || m.mod === 3) return undefined;
    let a = insn.disp ?? 0;
    if (insn.sib) {
      const { scale, index, base } = insn.sib;
      if (index !== Reg.esp) {
        const i = known(index);
        if (i === undefined) return undefined;
        a += i * scale;
      }
      if (!(m.mod === 0 && base === 5)) {
        const b = known(base);
        if (b === undefined) return undefined;
        a += b;
      }
    } else if (!(m.mod === 0 && m.rm === 5)) {
      const b = known(m.rm);
      if (b === undefined) return undefined;
      a += b;
    }
    return a >>> 0;
  };
  const store = (insn: Instruction, value: number | undefined) => {
    const a = address(insn);
    if (a !== undefined && value !== undefined) {
      stores.push({ va: insn.va, address: a, value: value | 0 });
    }
  };

  for (let va = startVa; va < endVa;) {
    const insn = decodeInstruction(code, va - codeVa, codeVa);
    const { opcode: op, modrm: m } = insn;
    const next = va + insn.length;
    let handled = true;
    if (op === 0x6a || op === 0x68) {
      stack.push(insn.imm);
    } else if (op >= 0x50 && op <= 0x57) {
      stack.push(known(op & 7));
    } else if (op === 0xff && m!.reg === 6) {
      stack.push(m!.mod === 3 ? known(m!.rm) : undefined);
    } else if (op >= 0x58 && op <= 0x5f) {
      stack.pop();
      regs[op & 7] = undefined;
    } else if (
      (op === 0x83 || op === 0x81) &&
      m!.mod === 3 &&
      m!.rm === Reg.esp
    ) {
      if (m!.reg === 0) stack.splice(Math.max(0, stack.length - insn.imm! / 4));
      else if (m!.reg === 5) {
        for (let i = 0; i < insn.imm! / 4; i++) stack.push(undefined);
      }
    } else if (op >= 0xb8 && op <= 0xbf && !insn.opsize16) {
      regs[op & 7] = insn.imm! | 0;
    } else if (
      (op === 0x31 || op === 0x33 || op === 0x29 || op === 0x2b) &&
      m!.mod === 3 &&
      m!.reg === m!.rm &&
      !insn.opsize16
    ) {
      regs[m!.reg] = 0;
    } else if (op === 0x8b && m!.mod === 3 && !insn.opsize16) {
      regs[m!.reg] = known(m!.rm);
    } else if (op === 0x89 && !insn.opsize16) {
      if (m!.mod === 3) regs[m!.rm] = known(m!.reg);
      else store(insn, known(m!.reg));
    } else if (op === 0xc7 && m!.reg === 0 && !insn.opsize16) {
      if (m!.mod === 3) regs[m!.rm] = insn.imm! | 0;
      else store(insn, insn.imm);
    } else if (op === 0xa3 && !insn.opsize16) {
      if (known(Reg.eax) !== undefined) {
        stores.push({ va, address: insn.disp! >>> 0, value: known(Reg.eax)! });
      }
    } else if (op === 0xe8) {
      calls.push({
        va,
        target: (next + insn.imm!) >>> 0,
        args: [...stack].reverse(),
      });
      regs[Reg.eax] = regs[Reg.ecx] = regs[Reg.edx] = undefined;
    } else {
      handled = false;
    }
    if (!handled) {
      const written = clobbered(insn);
      if (written === 'all') regs.fill(undefined);
      else for (const r of written) regs[r] = undefined;
    }
    va = next;
  }
  return { stores, calls };
}

/** The stores of `constants` as an address → value map; a later store to an address wins. */
export function literalMap(constants: FunctionConstants): Map<number, number> {
  return new Map(constants.stores.map((s) => [s.address, s.value]));
}
