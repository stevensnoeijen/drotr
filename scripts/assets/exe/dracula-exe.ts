import { createHash } from 'node:crypto';

import { parsePe, sectionAt, sectionBytes, type PeImage } from './pe';
import { functionConstants, literalMap, type FunctionConstants } from './x86';

/**
 * SHA-256 of the English DRACULA.EXE (October 1997) that every address in
 * the extractors refers to. Other releases (e.g. the Dutch one) are other
 * builds with the tables elsewhere.
 */
export const DRACULA_EXE_SHA256 =
  'cf1d23cc10ec59ad43abfee20ae9675b96e7380c0a012966b0f484bee48615f5';

/**
 * The functions the extractors read, as [first VA, end VA). The ranges are
 * the function bodies as the Ghidra 12.2 analysis of that build delimits them.
 */
export const FUNCTIONS = {
  /** New game: builds the council province map from its pieces (calls FUN_00421c60). */
  councilSetup: [0x415550, 0x415c76],
  /** Building placements per county (calls FUN_00448997). */
  buildingPlacements: [0x414790, 0x414dae],
  /** Garrison camp spots: literal initialiser. */
  campSpots: [0x414db0, 0x4152c4],
  /** Army entry cells per (county, neighbour): literal initialiser. */
  entryCells: [0x424e61, 0x425185],
  /** Council movement arrows: literal initialiser. */
  moveArrows: [0x4316e4, 0x431fc1],
  /** Unit sprite tables: literal initialiser. */
  unitSprites: [0x454a00, 0x454ec6],
  /** Sound loader: loads every sound in id order (calls FUN_00423ff0). */
  soundLoader: [0x424400, 0x424b4a],
} as const satisfies Record<string, readonly [number, number]>;

/** Thrown for an executable these extractors cannot read. */
export class DraculaExeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DraculaExeError';
  }
}

/** The parsed executable plus cached per-function constants. */
export interface DraculaExe {
  readonly image: PeImage;
  /** Constant stores and call arguments of one function. */
  constants(fn: readonly [number, number]): FunctionConstants;
  /** The constant dword stores of one function as address → value (later stores win). */
  literals(fn: readonly [number, number]): Map<number, number>;
}

/**
 * Opens DRACULA.EXE for extraction.
 *
 * @throws {DraculaExeError} unless it is the build the addresses refer to.
 */
export function openDraculaExe(bytes: Uint8Array): DraculaExe {
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== DRACULA_EXE_SHA256) {
    throw new DraculaExeError(
      `DRACULA.EXE has SHA-256 ${sha}; the extractors only know the English ` +
        `October 1997 build (${DRACULA_EXE_SHA256}). Point DRACULA_CD_DIR at that CD.`
    );
  }
  const image = parsePe(bytes);
  const cache = new Map<number, FunctionConstants>();
  const constants = (fn: readonly [number, number]) => {
    let c = cache.get(fn[0]);
    if (!c) {
      const section = sectionAt(image, fn[0]);
      if (!section) {
        throw new DraculaExeError(
          `no section holds the function at 0x${fn[0].toString(16)}`
        );
      }
      c = functionConstants(
        sectionBytes(image, section),
        section.va,
        fn[0],
        fn[1]
      );
      cache.set(fn[0], c);
    }
    return c;
  };
  return {
    image,
    constants,
    literals: (fn) => literalMap(constants(fn)),
  };
}
