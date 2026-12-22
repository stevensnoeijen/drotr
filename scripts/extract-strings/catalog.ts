/**
 * Builds the runtime catalog (`src/game/i18n/<lang>.json`) of one language
 * edition from its extracted strings.
 *
 * Every key the game reads is defined once, in `catalog-spec.ts`, as a
 * template over the English executable's fragments. For the English edition
 * the fragments are looked up and the template rendered as it is. For
 * another edition each fragment is replaced by its counterpart from the
 * alignment (`align.ts`), keeping the lines and values of the English
 * template. Where the translator split a message into other fragments the
 * alignment has no counterpart, and the edition's override (written in the
 * same template language over its own fragments) is used instead; a key
 * without either is left out, so the game falls back to English for it.
 *
 * Three parts need no spec because they are recognised by their shape in
 * any edition: the county names (the twelve-name list the event texts splice
 * in), the help screens and the credits.
 */
import type { Alignment } from './align';
import type { ExeString } from './exe-strings';
import { HELP_SECTIONS, helpLayout } from './groups';
import {
  args,
  fragments,
  isCountyArg,
  parseTemplate,
  renderTemplate,
  retext,
  type Line,
} from './template';

/** A key's template, or an event message's title and text located together. */
export type SpecValue = string | { title: string; text: string };
/** Templates by dotted catalog key. */
export type CatalogSpec = Record<string, SpecValue>;
/** An edition's own templates; `null` marks a key the edition has no text for. */
export type Overrides = Record<string, SpecValue | null>;

/** How a catalog entry was made, for the report. */
export type EntrySource = 'reference' | 'aligned' | 'override' | 'shape';

export interface CatalogResult {
  /** Rendered strings by dotted key, in catalog order. */
  entries: Map<string, string>;
  sources: Map<string, EntrySource>;
  /** Spec keys the edition has no text for. */
  missing: string[];
}

/** Thrown when a template does not match the strings it is written against. */
export class CatalogError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogError';
  }
}

/**
 * Catalog keys of the county-name list, in the order the executable lists
 * the names (the event texts' switch order: alphabetical, but Ostrov last).
 * The keys are the map ids of `gamedata.json`.
 */
export const COUNTY_LIST_KEYS = [
  'braila',
  'brasov',
  'cuerta',
  'fagaras',
  'giurgiu',
  'hirsova',
  'pitesti',
  'rasova',
  'sibiu',
  'snagov',
  'tirgo',
  'ostrov',
] as const;
const COUNTIES = COUNTY_LIST_KEYS.length;
/** A county list needs to repeat at least this often to be told apart from chance. */
const MIN_COUNTY_LISTS = 3;

/**
 * How many strings a message's stretch may hold besides its own fragments
 * (a building-name list, a fragment the template leaves out) before the
 * fragments no longer count as one message.
 */
const LOCATE_SLACK = 8;

/** Stands for one whole county list in the token view. */
const COUNTY_TOKEN = '\u0000counties';

/**
 * The county-name list: the sequence of twelve strings that repeats most
 * often (every event text that names a county splices in the full list).
 *
 * @throws {CatalogError} if no such list repeats.
 */
export function countyList(strings: readonly ExeString[]): string[] {
  const counts = new Map<string, number>();
  for (let i = 0; i + COUNTIES <= strings.length; i++) {
    const names = strings.slice(i, i + COUNTIES).map((s) => s.text);
    if (new Set(names).size !== COUNTIES) continue;
    const key = names.join('\u0000');
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: [string, number] | undefined;
  for (const entry of counts) if (!best || entry[1] > best[1]) best = entry;
  if (!best || best[1] < MIN_COUNTY_LISTS) {
    throw new CatalogError('no repeated list of twelve county names found');
  }
  return best[0].split('\u0000');
}

/** The strings with every county list collapsed into one token, and where each token starts. */
interface TokenView {
  tokens: string[];
  start: number[];
}

function tokenView(
  strings: readonly ExeString[],
  counties: string[]
): TokenView {
  const tokens: string[] = [];
  const start: number[] = [];
  for (let i = 0; i < strings.length;) {
    start.push(i);
    if (counties.every((c, k) => strings[i + k]?.text === c)) {
      tokens.push(COUNTY_TOKEN);
      i += COUNTIES;
    } else {
      tokens.push(strings[i].text.trim());
      i++;
    }
  }
  return { tokens, start };
}

/**
 * Every shortest stretch of `view` that holds all fragments of a template
 * (and a county list per county value), as the string indices of the
 * fragments in reading order. The game's fragments of one message are
 * stored together, though not always in reading order.
 */
function locate(lines: Line[], view: TokenView): number[][] {
  const wanted = [
    ...fragments(lines),
    ...args(lines)
      .filter(isCountyArg)
      .map(() => COUNTY_TOKEN),
  ];
  const need = new Map<string, number>();
  for (const w of wanted) need.set(w, (need.get(w) ?? 0) + 1);
  const have = new Map<string, number>();
  let missing = wanted.length;
  const found: [number, number][] = [];
  const { tokens } = view;
  for (let left = 0, right = 0; right < tokens.length; right++) {
    const t = tokens[right];
    if (need.has(t)) {
      const h = (have.get(t) ?? 0) + 1;
      have.set(t, h);
      if (h <= need.get(t)!) missing--;
    }
    while (missing === 0) {
      found.push([left, right]);
      const l = tokens[left];
      if (need.has(l)) {
        const h = have.get(l)! - 1;
        have.set(l, h);
        if (h < need.get(l)!) missing++;
      }
      left++;
    }
  }
  if (!found.length) return [];
  const shortest = Math.min(...found.map(([l, r]) => r - l));
  if (shortest + 1 - wanted.length > LOCATE_SLACK) return [];
  return found
    .filter(([l, r]) => r - l === shortest)
    .map(([l, r]) => {
      const used = new Map<string, number>();
      return fragments(lines).map((f) => {
        const skip = used.get(f) ?? 0;
        used.set(f, skip + 1);
        let seen = 0;
        for (let i = l; i <= r; i++) {
          if (tokens[i] === f && seen++ === skip) return view.start[i];
        }
        throw new CatalogError(`fragment "${f}" lost while locating`);
      });
    });
}

/** One template for locating: a message's title and text are parsed as one, title first. */
const joined = (value: SpecValue): string =>
  typeof value === 'string' ? value : `${value.title}\n${value.text}`;

/** Splits a rendered joined message back into its title and text. */
function split(key: string, value: SpecValue, rendered: string) {
  if (typeof value === 'string') return [[key, rendered]] as [string, string][];
  const titleLines = value.title.split('\n').length;
  const lines = rendered.split('\n');
  return [
    [`${key}.title`, lines.slice(0, titleLines).join('\n')],
    [`${key}.text`, lines.slice(titleLines).join('\n')],
  ] as [string, string][];
}

/** How far apart a derived message's fragments may lie beyond the English stretch. */
const DERIVED_SLACK = 16;

export interface EditionStrings {
  strings: readonly ExeString[];
}

export interface CatalogInput {
  spec: CatalogSpec;
  /** The English edition every spec template is written against. */
  reference: EditionStrings;
  /** Another edition, aligned against the reference; without it the reference's catalog is built. */
  target?: EditionStrings & { alignment: Alignment; overrides?: Overrides };
}

/**
 * Builds a catalog (see the file comment).
 *
 * @throws {CatalogError} when a spec template is not in the reference build,
 * or an override is not in the target build.
 */
export function buildCatalog({
  spec,
  reference,
  target,
}: CatalogInput): CatalogResult {
  const entries = new Map<string, string>();
  const sources = new Map<string, EntrySource>();
  const missing: string[] = [];
  const own = target ?? reference;
  const refCounties = countyList(reference.strings);
  const ownCounties = target ? countyList(target.strings) : refCounties;
  const refView = tokenView(reference.strings, refCounties);
  const ownView = target ? tokenView(target.strings, ownCounties) : refView;

  const put = (pairs: [string, string][], source: EntrySource) => {
    for (const [k, v] of pairs) {
      entries.set(k, v);
      sources.set(k, source);
    }
  };

  // Shapes: county names, help screens, credits.
  put(
    COUNTY_LIST_KEYS.map((k, i) => [`counties.${k}`, ownCounties[i]]),
    'shape'
  );

  for (const [key, value] of Object.entries(spec)) {
    const lines = parseTemplate(joined(value));
    const located = locate(lines, refView);
    if (!located.length) {
      throw new CatalogError(
        `${key}: "${joined(value)}" is not in the reference build`
      );
    }
    if (!target) {
      put(split(key, value, renderTemplate(lines)), 'reference');
      continue;
    }
    const override = target.overrides?.[key];
    if (override === null) {
      missing.push(key);
      continue;
    }
    if (override !== undefined) {
      const own = parseTemplate(joined(override));
      if (args(own).sort().join() !== args(lines).sort().join()) {
        throw new CatalogError(
          `${key}: override values {${args(own)}} differ from {${args(lines)}}`
        );
      }
      if (!locate(own, ownView).length) {
        throw new CatalogError(
          `${key}: override "${joined(override)}" is not in the target build`
        );
      }
      put(split(key, override, renderTemplate(own)), 'override');
      continue;
    }
    const derived = derive(lines, located, target, ownCounties);
    if (derived === undefined) {
      missing.push(key);
      continue;
    }
    put(split(key, value, derived), 'aligned');
  }

  const help = helpLayout(own.strings);
  const sectionText = ([start, end]: [number, number]) =>
    own.strings
      .slice(start, end)
      .map((s) => s.text.trimEnd())
      .join('\n');
  const names = [
    ...HELP_SECTIONS.battle.map((s) => `help.battle.${s}`),
    ...HELP_SECTIONS.council.map((s) => `help.council.${s}`),
  ];
  put(
    help.sections.map((range, k) => [
      names[k],
      helpSectionText(own.strings, range, help.sections[k + 1]?.[0]),
    ]),
    'shape'
  );
  put([['credits.text', sectionText(help.credits)]], 'shape');

  return { entries, sources, missing };
}

/** The most blank lines in a row the help tables have; a longer gap is another table. */
const MAX_BLANK_LINES = 16;

/**
 * The lines of a help section, with the blank lines of the original's table.
 * A blank line is a table entry that points at an empty buffer instead of a
 * string, so it shows as a gap between the table slots of two strings. The
 * blank lines up to the next section's heading belong to this section, so the
 * lines of all sections added up are the whole table (the help screen scrolls
 * by those lines).
 */
export function helpSectionText(
  strings: readonly ExeString[],
  [start, end]: [number, number],
  nextStart?: number
): string {
  const lines: string[] = [];
  const blanks = (from?: number, to?: number) => {
    if (from === undefined || to === undefined) return;
    const n = (to - from) / 4 - 1;
    // A far or backward slot is a string some other table points at, not a blank line.
    if (n > 0 && n <= MAX_BLANK_LINES) lines.push(...Array(n).fill(''));
  };
  let last: number | undefined;
  for (const s of strings.slice(start, end)) {
    blanks(last, s.slot);
    lines.push(s.text.trimEnd());
    last = s.slot;
  }
  if (nextStart !== undefined) blanks(last, strings[nextStart].slot);
  return lines.join('\n');
}

/**
 * The English template re-spelled with the target's counterparts, if every
 * fragment has one nearby and every value can be placed.
 *
 * Where a county name goes is known from the data: the county list sits
 * right between the fragments around the value, in either build. Where a
 * number goes is not (a translation may put it elsewhere in the sentence),
 * so a template with any other value is never derived: it needs an override.
 */
function derive(
  lines: Line[],
  located: number[][],
  target: EditionStrings & { alignment: Alignment },
  counties: string[]
): string | undefined {
  if (!args(lines).every(isCountyArg)) return undefined;
  const isListAt = (i: number) =>
    counties.every((c, k) => target.strings[i + k]?.text === c);
  for (const indices of located) {
    const other = indices.map((i) => target.alignment.fromReference[i]);
    if (other.some((o) => o < 0)) continue;
    const span = (xs: number[]) => Math.max(...xs) - Math.min(...xs);
    const listCount = args(lines).length;
    if (span(other) > span(indices) + listCount * COUNTIES + DERIVED_SLACK) {
      continue;
    }
    if (!countiesInPlace(lines, other, isListAt)) continue;
    const texts = other.map((o) => target.strings[o].text);
    return renderTemplate(retext(lines, texts));
  }
  return undefined;
}

/** Whether every county value of `lines` has a county list right after the fragment before it and right before the one after it. */
function countiesInPlace(
  lines: Line[],
  indices: number[],
  isListAt: (i: number) => boolean
): boolean {
  const parts = lines.flat();
  let fragment = 0;
  for (let p = 0; p < parts.length; p++) {
    const part = parts[p];
    if ('text' in part) {
      fragment++;
      continue;
    }
    const before = fragment > 0 ? indices[fragment - 1] : undefined;
    const after = fragment < indices.length ? indices[fragment] : undefined;
    if (before !== undefined && !isListAt(before + 1)) return false;
    if (after !== undefined && !isListAt(after - COUNTIES)) return false;
  }
  return true;
}

/** The dotted entries as a nested object, for the JSON file. */
export function nest(entries: Map<string, string>): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    const path = key.split('.');
    let node = root;
    for (const p of path.slice(0, -1)) {
      const next = node[p];
      if (typeof next === 'string') {
        throw new CatalogError(`key ${key} nests under the string ${p}`);
      }
      node = (next as Record<string, unknown> | undefined) ?? (node[p] = {});
    }
    node[path[path.length - 1]] = value;
  }
  return root;
}
