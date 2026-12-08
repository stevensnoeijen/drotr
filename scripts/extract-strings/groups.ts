/**
 * Sorts the strings of a build into groups (events, tooltips, help, ...).
 *
 * The compiler keeps each source file's string literals together, so a
 * group is a stretch of `.data`. In the English build each stretch starts at
 * a known string (`ANCHORS`). Another build is grouped through its
 * alignment with the English one: a string takes the group of its English
 * counterpart, or of the nearest string before it that has one. On top of
 * that, three groups are recognised by their shape in any build: file paths,
 * the help screens (pointer-table lines between `---=== ... ===---`
 * headings) and the credits (the pointer-table lines just before them).
 */
import type { Alignment } from './align';
import type { ExeString } from './exe-strings';

export const GROUPS = [
  'runtime',
  'ai-debug',
  'easter-egg',
  'cheats',
  'credits',
  'help-battle',
  'help-council',
  'paths',
  'system',
  'events',
  'council',
  'battle',
  'barks',
  'other',
] as const;
export type StringGroup = (typeof GROUPS)[number];

/** Where each English stretch starts, in `.data` order. */
const ANCHORS: [StringGroup, string][] = [
  ['ai-debug', 'CType not 2 or 5'],
  ['easter-egg', '  and with a boiling pot on his head!!'],
  ['cheats', 'BETTERBRICKS'],
  ['system', 'Counties\\Tirgo.map'],
  ['system', 'Art/Battle.art'],
  ['events', 'Prepare for battle!'],
  ['council', 'In Braila'],
  ['battle', 'Formation walk'],
  ['barks', "Yeah..let's RUUUN!!"],
  ['other', "You're on your own "],
];
/** The string the `other` anchor names is still a bark: the stretch starts after it. */
const STARTS_AFTER: ReadonlySet<StringGroup> = new Set(['other']);

/** Thrown when the reference build is not laid out the way the anchors expect. */
export class GroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GroupError';
  }
}

/** A file name or folder, e.g. `Counties\Tirgo.map` or `Saves\`. */
const PATH =
  /^[\\/]?(?:[\w.*-]+[\\/])+[\w.*-]*$|^[\w-]+\.(?:map|wg|cin|art|ttf|tmp|cfg|tga)$/i;
export const isPath = (text: string): boolean => PATH.test(text);

/** A help screen heading, e.g. `   ---=== B U T T O N S ===---`. */
const HEADING = /^\s*---===.*===---\s*$/;
export const isHelpHeading = (text: string): boolean => HEADING.test(text);

/** Sections per help screen: the battle help has 8, the council help 9. */
export const HELP_SECTIONS = {
  battle: [
    'navigate',
    'defaultActions',
    'buttons',
    'select',
    'group',
    'map',
    'miscellaneous',
    'screenshots',
  ],
  council: [
    'navigate',
    'mainScreen',
    'training',
    'movements',
    'constructions',
    'information',
    'administration',
    'spies',
    'screenshots',
  ],
} as const;

/** The help screens and the credits, found by their shape. */
export interface HelpLayout {
  /** Index ranges [first, end) of each section, battle sections first. */
  sections: [number, number][];
  /** Index range [first, end) of the credits lines. */
  credits: [number, number];
}

const isTable = (s: ExeString) => s.refs.includes('table');

/**
 * The help sections (a heading and the pointer-table lines after it) and the
 * credits (the unbroken run of pointer-table lines before the first heading).
 *
 * @throws {GroupError} unless there are as many sections as `HELP_SECTIONS` names.
 */
export function helpLayout(strings: readonly ExeString[]): HelpLayout {
  const headings = strings.flatMap((s, i) =>
    isTable(s) && isHelpHeading(s.text) ? [i] : []
  );
  const expected = HELP_SECTIONS.battle.length + HELP_SECTIONS.council.length;
  if (headings.length !== expected) {
    throw new GroupError(
      `expected ${expected} help headings, found ${headings.length}`
    );
  }
  const sections = headings.map((start, k): [number, number] => {
    let end = start + 1;
    const limit = headings[k + 1] ?? strings.length;
    while (end < limit && isTable(strings[end])) end++;
    return [start, end];
  });
  let first = headings[0];
  while (first > 0 && isTable(strings[first - 1])) first--;
  return { sections, credits: [first, headings[0]] };
}

/** Group of every English string, by the anchors and the shapes above. */
export function groupReference(strings: readonly ExeString[]): StringGroup[] {
  const groups: StringGroup[] = [];
  let from = 0;
  let current: StringGroup = 'runtime';
  for (const [group, text] of ANCHORS) {
    const at = strings.findIndex((s, i) => i >= from && s.text === text);
    if (at < 0) {
      throw new GroupError(
        `"${text}" (start of the ${group} strings) not found in the reference build`
      );
    }
    const start = STARTS_AFTER.has(group) ? at + 1 : at;
    while (groups.length < start) groups.push(current);
    current = group;
    from = at + 1;
  }
  while (groups.length < strings.length) groups.push(current);
  return withShapes(strings, groups);
}

/** Group of every string of another build, through its alignment with the reference. */
export function groupByAlignment(
  strings: readonly ExeString[],
  alignment: Alignment,
  referenceGroups: readonly StringGroup[]
): StringGroup[] {
  let last: StringGroup = 'runtime';
  const groups = strings.map((_, i) => {
    const r = alignment.toReference[i];
    if (r >= 0) last = referenceGroups[r];
    return last;
  });
  return withShapes(strings, groups);
}

/** Paths, help and credits override the stretch a string lies in. */
function withShapes(
  strings: readonly ExeString[],
  groups: StringGroup[]
): StringGroup[] {
  const out = strings.map((s, i) => (isPath(s.text) ? 'paths' : groups[i]));
  const { sections, credits } = helpLayout(strings);
  for (let i = credits[0]; i < credits[1]; i++) out[i] = 'credits';
  sections.forEach(([start, end], k) => {
    const group =
      k < HELP_SECTIONS.battle.length ? 'help-battle' : 'help-council';
    for (let i = start; i < end; i++) out[i] = group;
  });
  return out;
}
