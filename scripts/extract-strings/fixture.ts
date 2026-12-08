/**
 * Builds synthetic string lists, as `findExeStrings` returns them, for the
 * catalog and grouping tests: the real executables are original commercial
 * content and are not committed.
 */
import type { ExeString, StringRef } from './exe-strings';
import { COUNTY_LIST_KEYS } from './catalog';
import { HELP_SECTIONS } from './groups';

/** The county names in list order, as the event texts splice them in. */
export const COUNTY_NAMES = COUNTY_LIST_KEYS.map((k) =>
  k === 'tirgo' ? 'Tirgoviste' : k[0].toUpperCase() + k.slice(1)
);

/** The texts with consecutive addresses; `table` texts are listed by a pointer table. */
export function strings(
  texts: readonly (string | { table: string })[]
): ExeString[] {
  return texts.map((t, i) => {
    const text = typeof t === 'string' ? t : t.table;
    const refs: StringRef[] = typeof t === 'string' ? ['code'] : ['table'];
    return {
      section: '.data',
      offset: 0x1000 + i * 0x20,
      va: 0x46a000 + i * 0x20,
      text,
      refs,
    };
  });
}

/**
 * Credits lines, then every help section as a heading and one line, all from
 * a pointer table, with each line tagged by `tag` (e.g. a language).
 */
export function helpBlock(tag: string): { table: string }[] {
  const sections = [...HELP_SECTIONS.battle, ...HELP_SECTIONS.council];
  return [
    { table: `  Credits ${tag}` },
    { table: '    Per Simonsson' },
    ...sections.flatMap((s) => [
      { table: `   ---=== ${s.toUpperCase()} ===---` },
      { table: `${s} help ${tag}` },
    ]),
  ];
}
