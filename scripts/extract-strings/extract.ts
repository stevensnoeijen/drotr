/**
 * Extracts the strings of one language edition: the raw list (every string
 * with its place in the file and its group, `assets/strings/<lang>.raw.json`)
 * and the runtime catalog (`src/game/i18n/<lang>.json`).
 */
import { createHash } from 'node:crypto';

import { parsePe, type PeImage } from '../assets/exe/pe';
import { alignStrings, type Alignment } from './align';
import {
  buildCatalog,
  nest,
  type CatalogResult,
  type CatalogSpec,
  type Overrides,
} from './catalog';
import { findExeStrings, type ExeString, type StringRef } from './exe-strings';
import {
  GROUPS,
  groupByAlignment,
  groupReference,
  type StringGroup,
} from './groups';
import { readResources, type Resources } from './resource-strings';

/** The language code of the edition every other one is aligned against. */
export const REFERENCE_LANGUAGE = 'en';

/** One language edition's executable, parsed and its strings found. */
export interface Edition {
  lang: string;
  /** File name of the executable on the CD, as the CD spells it. */
  file: string;
  encoding: string;
  sha256: string;
  size: number;
  image: PeImage;
  strings: ExeString[];
  resources: Resources;
}

export interface EditionInput {
  lang: string;
  file: string;
  bytes: Uint8Array;
  /** TextDecoder label of the edition's codepage (default Windows-1252). */
  encoding?: string;
}

/** Parses an edition's executable and finds its strings. */
export function readEdition({
  lang,
  file,
  bytes,
  encoding = 'windows-1252',
}: EditionInput): Edition {
  const image = parsePe(bytes);
  return {
    lang,
    file,
    encoding,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    size: bytes.length,
    image,
    strings: findExeStrings(image, { encoding }),
    resources: readResources(image),
  };
}

const hex = (n: number) => `0x${n.toString(16)}`;

/** One entry of `<lang>.raw.json`. */
export interface RawString {
  /** File offset, hex. */
  offset: string;
  /** Virtual address, hex. */
  va: string;
  group: StringGroup;
  refs: StringRef[];
  text: string;
  /** Another edition only: VA (hex) of the English string this one lines up with. */
  en?: string;
}

/** `assets/strings/<lang>.raw.json`. */
export interface RawFile {
  lang: string;
  source: { file: string; size: number; sha256: string; encoding: string };
  sections: {
    name: string;
    va: string;
    offset: string;
    size: string;
  }[];
  /** Resource types in `.rsrc` and the strings of its string tables, if any. */
  resources: {
    types: string[];
    strings: {
      id: number;
      language: string;
      offset: string;
      va: string;
      text: string;
    }[];
  };
  /** How many strings each group holds. */
  groups: Partial<Record<StringGroup, number>>;
  strings: RawString[];
}

export interface Extraction {
  raw: RawFile;
  catalog: CatalogResult;
  /** The catalog as nested JSON. */
  json: Record<string, unknown>;
}

/** The reference edition's groups, computed once and passed to the others. */
export interface Reference {
  edition: Edition;
  groups: StringGroup[];
}

export const referenceOf = (edition: Edition): Reference => ({
  edition,
  groups: groupReference(edition.strings),
});

/**
 * Extracts the reference (English) edition, or another edition aligned
 * against it with its overrides.
 */
export function extractEdition(
  spec: CatalogSpec,
  reference: Reference,
  other?: { edition: Edition; overrides?: Overrides }
): Extraction {
  const edition = other?.edition ?? reference.edition;
  let alignment: Alignment | undefined;
  let groups = reference.groups;
  if (other) {
    alignment = alignStrings(
      reference.edition.strings.map((s) => s.text),
      other.edition.strings.map((s) => s.text)
    );
    groups = groupByAlignment(other.edition.strings, alignment, groups);
  }
  const catalog = buildCatalog({
    spec,
    reference: reference.edition,
    target:
      other && alignment
        ? {
            strings: other.edition.strings,
            alignment,
            overrides: other.overrides,
          }
        : undefined,
  });
  const counts: Partial<Record<StringGroup, number>> = {};
  for (const g of GROUPS) {
    const n = groups.filter((x) => x === g).length;
    if (n) counts[g] = n;
  }
  const raw: RawFile = {
    lang: edition.lang,
    source: {
      file: edition.file,
      size: edition.size,
      sha256: edition.sha256,
      encoding: edition.encoding,
    },
    sections: edition.image.sections.map((s) => ({
      name: s.name,
      va: hex(edition.image.imageBase + s.virtualAddress),
      offset: hex(s.pointerToRawData),
      size: hex(s.sizeOfRawData),
    })),
    resources: {
      types: edition.resources.types,
      strings: edition.resources.strings.map((s) => ({
        id: s.id,
        language: hex(s.language),
        offset: hex(s.offset),
        va: hex(s.va),
        text: s.text,
      })),
    },
    groups: counts,
    strings: edition.strings.map((s, i) => {
      const entry: RawString = {
        offset: hex(s.offset),
        va: hex(s.va),
        group: groups[i],
        refs: s.refs,
        text: s.text,
      };
      const r = alignment?.toReference[i] ?? -1;
      if (r >= 0) entry.en = hex(reference.edition.strings[r].va);
      return entry;
    }),
  };
  return { raw, catalog, json: nest(catalog.entries) };
}

/** JSON as the extractor writes it: two-space indent and a final newline. */
export const toJson = (value: unknown): string =>
  `${JSON.stringify(value, null, 2)}\n`;
