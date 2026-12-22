import { describe, expect, it } from 'vitest';

import { alignStrings } from './align';
import {
  buildCatalog,
  CatalogError,
  countyList,
  helpSectionText,
  nest,
  type CatalogSpec,
  type Overrides,
} from './catalog';
import { COUNTY_NAMES, helpBlock, strings } from './fixture';

const C = COUNTY_NAMES;

const reference = strings([
  'Start',
  'Selects training',
  'Selects movements',
  ...helpBlock('en'),
  'Bad news!',
  'Two knights of',
  ...C,
  'fell in love.',
  'A spy was caught!',
  "We've lost a spy in",
  ...C,
  '.',
  'Disaster!',
  'The storehouses of',
  ...C,
  'have been ravaged by fire.',
  "We've lost",
  'sacks of our',
  'grain!',
  'End',
]);

// The same layout, translated; the storehouse text is split differently.
const dutch = strings([
  'Start',
  'Selecteer training',
  'Selecteer bewegingen',
  ...helpBlock('nl'),
  'Slecht nieuws!',
  'Twee ridders van',
  ...C,
  'werden verliefd.',
  'Een spion is gevangen',
  'genomen! We verloren een spion in',
  ...C,
  '.',
  'Een ramp!',
  'De pakhuizen van',
  ...C,
  'zijn verwoest door het',
  'vuur. We hebben',
  'zakken',
  'van ons graan',
  'verloren!',
  'End',
]);

const SPEC: CatalogSpec = {
  'events.storehouseFire': {
    title: 'Disaster!',
    text: "The storehouses of|{{county}}\nhave been ravaged by fire.\nWe've lost|{{count}}|sacks of our\ngrain!",
  },
  'events.knightsDuel': {
    title: 'Bad news!',
    text: 'Two knights of|{{county}}\nfell in love.',
  },
  'events.spyCaught': {
    title: 'A spy was caught!',
    text: "We've lost a spy in|{{county}}|.",
  },
  'council.tabs.training': 'Selects training',
  'council.tabs.movements': 'Selects movements',
};

const alignment = alignStrings(
  reference.map((s) => s.text),
  dutch.map((s) => s.text)
);
const target = (overrides?: Overrides) => ({
  strings: dutch,
  alignment,
  overrides,
});

describe('countyList', () => {
  it('is the twelve names that repeat together most often', () => {
    expect(countyList(reference)).toEqual(C);
  });

  it('fails without a repeated list', () => {
    expect(() => countyList(strings(['a', ...C, 'b']))).toThrow(CatalogError);
  });
});

describe('buildCatalog for the reference edition', () => {
  const { entries, sources, missing } = buildCatalog({
    spec: SPEC,
    reference: { strings: reference },
  });

  it('renders every spec key from the reference fragments', () => {
    expect(entries.get('events.storehouseFire.title')).toBe('Disaster!');
    expect(entries.get('events.storehouseFire.text')).toBe(
      "The storehouses of {{county}}\nhave been ravaged by fire.\nWe've lost {{count}} sacks of our\ngrain!"
    );
    expect(entries.get('council.tabs.training')).toBe('Selects training');
    expect(sources.get('council.tabs.training')).toBe('reference');
    expect(missing).toEqual([]);
  });

  it('names the counties from the list, Tirgoviste as the map id tirgo', () => {
    expect(entries.get('counties.tirgo')).toBe('Tirgoviste');
    expect(entries.get('counties.ostrov')).toBe('Ostrov');
    expect(sources.get('counties.braila')).toBe('shape');
  });

  it('collects the help sections and credits by their shape', () => {
    expect(entries.get('help.battle.buttons')).toBe(
      '   ---=== BUTTONS ===---\nbuttons help en'
    );
    expect(entries.get('help.council.spies')).toBe(
      '   ---=== SPIES ===---\nspies help en'
    );
    expect(entries.get('credits.text')).toBe('  Credits en\n    Per Simonsson');
  });

  it('fails on a spec fragment the reference build lacks', () => {
    expect(() =>
      buildCatalog({
        spec: { 'x.y': 'Not in the executable' },
        reference: { strings: reference },
      })
    ).toThrow(CatalogError);
  });

  it('does not take fragments that lie too far apart for one message', () => {
    expect(() =>
      buildCatalog({
        spec: { 'x.y': 'Start\nEnd' },
        reference: { strings: reference },
      })
    ).toThrow(CatalogError);
  });
});

describe('buildCatalog for another edition', () => {
  it('re-spells a template with the aligned counterparts when the county sits in place', () => {
    const { entries, sources } = buildCatalog({
      spec: SPEC,
      reference: { strings: reference },
      target: target(),
    });
    expect(entries.get('events.knightsDuel.title')).toBe('Slecht nieuws!');
    expect(entries.get('events.knightsDuel.text')).toBe(
      'Twee ridders van {{county}}\nwerden verliefd.'
    );
    expect(entries.get('council.tabs.movements')).toBe('Selecteer bewegingen');
    expect(sources.get('council.tabs.movements')).toBe('aligned');
    expect(entries.get('help.council.spies')).toBe(
      '   ---=== SPIES ===---\nspies help nl'
    );
  });

  it('never derives a template with a number: where it goes is up to the translation', () => {
    const { entries, missing } = buildCatalog({
      spec: SPEC,
      reference: { strings: reference },
      target: target(),
    });
    expect(entries.has('events.storehouseFire.text')).toBe(false);
    expect(missing).toContain('events.storehouseFire');
  });

  it('takes an override, checked against the edition’s own strings', () => {
    const { entries, sources, missing } = buildCatalog({
      spec: SPEC,
      reference: { strings: reference },
      target: target({
        'events.storehouseFire': {
          title: 'Een ramp!',
          text: 'De pakhuizen van|{{county}}\nzijn verwoest door het\nvuur. We hebben|{{count}}|zakken\nvan ons graan|verloren!',
        },
        'events.spyCaught': null,
      }),
    });
    expect(entries.get('events.storehouseFire.text')).toBe(
      'De pakhuizen van {{county}}\nzijn verwoest door het\nvuur. We hebben {{count}} zakken\nvan ons graan verloren!'
    );
    expect(sources.get('events.storehouseFire.title')).toBe('override');
    expect(entries.has('events.spyCaught.title')).toBe(false);
    expect(missing).toEqual(['events.spyCaught']);
  });

  it('rejects an override with text the edition does not have', () => {
    expect(() =>
      buildCatalog({
        spec: SPEC,
        reference: { strings: reference },
        target: target({ 'council.tabs.training': 'Kies training' }),
      })
    ).toThrow(CatalogError);
  });

  it('rejects an override with other values than the spec', () => {
    expect(() =>
      buildCatalog({
        spec: SPEC,
        reference: { strings: reference },
        target: target({
          'events.knightsDuel': {
            title: 'Slecht nieuws!',
            text: 'Twee ridders van|{{place}}\nwerden verliefd.',
          },
        }),
      })
    ).toThrow(CatalogError);
  });
});

describe('nest', () => {
  it('turns dotted keys into nested objects, in order', () => {
    expect(
      nest(
        new Map([
          ['a.b', '1'],
          ['a.c.d', '2'],
          ['e', '3'],
        ])
      )
    ).toEqual({ a: { b: '1', c: { d: '2' } }, e: '3' });
  });

  it('rejects a key under a string', () => {
    expect(() =>
      nest(
        new Map([
          ['a', '1'],
          ['a.b', '2'],
        ])
      )
    ).toThrow(CatalogError);
  });
});

describe('helpSectionText', () => {
  /** Table strings at the given slots (VA of the dword in the pointer table). */
  const table = (slots: [string, number][]) =>
    strings(slots.map(([t]) => ({ table: t }))).map((s, i) => ({
      ...s,
      slot: 0x46bc80 + slots[i][1] * 4,
    }));

  it('keeps the blank lines of the original table, those up to the next heading too', () => {
    // The start of the battle help (0x46bc80): heading, blank, five lines, two blanks, next heading.
    const s = table([
      ['   ---=== NAVIGATE ===---', 0],
      ['Use ARROW keys', 2],
      ['Use ESC or RETURN', 6],
      ['   ---=== DEFAULT ===---', 9],
    ]);
    expect(helpSectionText(s, [0, 3], 3)).toBe(
      '   ---=== NAVIGATE ===---\n\nUse ARROW keys\n\n\n\nUse ESC or RETURN\n\n'
    );
  });

  it('adds no trailing blanks to the last section', () => {
    const s = table([
      ['   ---=== LAST ===---', 0],
      ['text', 1],
    ]);
    expect(helpSectionText(s, [0, 2])).toBe('   ---=== LAST ===---\ntext');
  });

  it('takes a string that another table points at for no run of blank lines', () => {
    const s = table([
      ['   ---=== A ===---', 0],
      ['stray', 8000],
      ['   ---=== B ===---', 3],
    ]);
    expect(helpSectionText(s, [0, 2], 2)).toBe('   ---=== A ===---\nstray');
  });

  it('adds no blanks where the slots are unknown', () => {
    const s = strings([{ table: 'one' }, { table: 'two' }]);
    expect(helpSectionText(s, [0, 2])).toBe('one\ntwo');
  });
});
