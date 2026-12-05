import { describe, expect, it } from 'vitest';

import { alignStrings } from './align';
import { helpBlock, strings } from './fixture';
import {
  groupByAlignment,
  GroupError,
  groupReference,
  helpLayout,
  isHelpHeading,
  isPath,
} from './groups';

describe('isPath', () => {
  it.each([
    ['Counties\\Tirgo.map', true],
    ['Audio\\Battle\\47.wg', true],
    ['audio/extras/06b.wg', true],
    ['Saves\\', true],
    ['\\Saves\\*.c', true],
    ['Dracula.cfg', true],
    ['SaveGame.tmp', true],
    ['SOFTWARE\\%s\\%s', false],
    ['S & K Backup to back', false],
    ['Disaster!', false],
  ])('%j -> %s', (text, expected) => {
    expect(isPath(text)).toBe(expected);
  });
});

describe('help layout', () => {
  it('recognises the headings', () => {
    expect(isHelpHeading('   ---=== B U T T O N S ===---')).toBe(true);
    expect(isHelpHeading('Walk                   - W')).toBe(false);
  });

  it('finds the sections and the credits before them', () => {
    const list = strings([
      'Art\\Loading.art',
      ...helpBlock('en'),
      'Art/Battle.art',
    ]);
    const { sections, credits } = helpLayout(list);
    expect(credits).toEqual([1, 3]);
    expect(sections).toHaveLength(17);
    expect(sections[0]).toEqual([3, 5]);
    expect(sections[16]).toEqual([35, 37]);
  });

  it('fails when a section is missing', () => {
    const list = strings(helpBlock('en').slice(0, -2));
    expect(() => helpLayout(list)).toThrow(GroupError);
  });
});

describe('groupReference', () => {
  const texts = [
    'incorrect header check',
    'CType not 2 or 5',
    'Method 0:',
    '  and with a boiling pot on his head!!',
    'BETTERBRICKS',
    'Counties\\Tirgo.map',
    'rb',
    ...helpBlock('en'),
    'Art/Battle.art',
    'Book Antiqua',
    'Prepare for battle!',
    'In Braila',
    'Formation walk',
    "Yeah..let's RUUUN!!",
    "You're on your own ",
    'H)I',
  ];

  it('groups the stretches between the anchors and by shape', () => {
    const groups = groupReference(strings(texts));
    const of = (text: string) => groups[texts.indexOf(text)];
    expect(of('incorrect header check')).toBe('runtime');
    expect(of('Method 0:')).toBe('ai-debug');
    expect(of('  and with a boiling pot on his head!!')).toBe('easter-egg');
    expect(of('BETTERBRICKS')).toBe('cheats');
    expect(of('Counties\\Tirgo.map')).toBe('paths');
    expect(of('rb')).toBe('system');
    expect(groups[texts.indexOf('rb') + 1]).toBe('credits');
    expect(groups[texts.indexOf('rb') + 3]).toBe('help-battle');
    expect(groups[texts.indexOf('Art/Battle.art') - 1]).toBe('help-council');
    expect(of('Book Antiqua')).toBe('system');
    expect(of('Prepare for battle!')).toBe('events');
    expect(of('In Braila')).toBe('council');
    expect(of('Formation walk')).toBe('battle');
    expect(of("You're on your own ")).toBe('barks');
    expect(of('H)I')).toBe('other');
  });

  it('fails on a build without the anchors', () => {
    expect(() => groupReference(strings(['a', ...helpBlock('en')]))).toThrow(
      GroupError
    );
  });

  it('groups another build through the alignment', () => {
    const other = texts.map((t) =>
      t === 'Prepare for battle!' ? 'Bereid je voor op de strijd!' : t
    );
    const text = (t: string | { table: string }) =>
      typeof t === 'string' ? t : t.table;
    const groups = groupByAlignment(
      strings(other),
      alignStrings(texts.map(text), other.map(text)),
      groupReference(strings(texts))
    );
    expect(groups[other.indexOf('Bereid je voor op de strijd!')]).toBe(
      'events'
    );
    expect(groups[other.indexOf('Book Antiqua')]).toBe('system');
  });
});
