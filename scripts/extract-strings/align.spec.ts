import { describe, expect, it } from 'vitest';

import { alignStrings, commonSubsequence, sharedStretchPairs } from './align';

/** The other build's counterpart of every reference string, as text (undefined when unpaired). */
const counterparts = (reference: string[], other: string[]) => {
  const { fromReference, toReference } = alignStrings(reference, other);
  // Both directions agree.
  fromReference.forEach((o, r) => {
    if (o >= 0) expect(toReference[o]).toBe(r);
  });
  return [...fromReference].map((o) => (o >= 0 ? other[o] : undefined));
};

describe('commonSubsequence', () => {
  it('pairs the longest run of identical strings in order', () => {
    expect(
      commonSubsequence(['a', 'x', 'b', 'c'], ['a', 'b', 'y', 'c'])
    ).toEqual([
      [0, 0],
      [2, 1],
      [3, 3],
    ]);
  });
});

describe('alignStrings', () => {
  it('pairs translated strings between identical anchors one to one', () => {
    expect(
      counterparts(
        ['Art\\Menu.art', 'Disaster!', 'Bad news!', 'Braila'],
        ['Art\\Menu.art', 'Een ramp!', 'Slecht nieuws!', 'Braila']
      )
    ).toEqual(['Art\\Menu.art', 'Een ramp!', 'Slecht nieuws!', 'Braila']);
  });

  it('leaves a stretch unpaired when the translation split a line', () => {
    expect(
      counterparts(
        ['Braila', 'Our spies in the county of', 'Sibiu'],
        ['Braila', 'Onze spionnen in', 'provincie', 'Sibiu']
      )
    ).toEqual(['Braila', undefined, 'Sibiu']);
  });

  it('narrows an uneven stretch down by its repeated strings', () => {
    const reference = [
      'Art',
      'Train five swordsmen',
      'In progress',
      'Click to cancel',
      'Train one knight',
      'In progress',
      'Click to cancel',
      'Use the scroller to move the view',
      'In progress',
      'Click to cancel',
      'Cost in gold',
      'End',
    ];
    const other = [
      'Art',
      'Train vijf zwaardvechters',
      'In uitvoering',
      'Klik hier om te annuleren',
      'Train een ridder',
      'In uitvoering',
      'Klik hier om te annuleren',
      'Gebruik de rechterbalk om het',
      'scherm te bewegen',
      'In uitvoering',
      'Klik hier om te annuleren',
      'Kosten in goud',
      'End',
    ];
    expect(counterparts(reference, other)).toEqual([
      'Art',
      'Train vijf zwaardvechters',
      'In uitvoering',
      'Klik hier om te annuleren',
      'Train een ridder',
      'In uitvoering',
      'Klik hier om te annuleren',
      undefined, // split in two: unknowable
      'In uitvoering',
      'Klik hier om te annuleren',
      'Kosten in goud',
      'End',
    ]);
  });

  it('does not slip where one message lost a fragment and the next gained one', () => {
    // Between two county lists ("Sibiu" stands for one), the English stretch
    // ends message A with two fragments and starts B with three; the Dutch one
    // ends A with three and starts B with two: same count, shifted by one.
    // The titles and first lines repeat in the same stretches on both sides.
    const reference = [
      'Sibiu',
      'a1',
      'a2',
      'Scouts reporting!',
      'Our spies in the',
      'county of',
      'Sibiu',
      'b1',
      'b2',
      'Scouts reporting!',
      'Our spies in the',
      'province of',
      'Sibiu',
    ];
    const other = [
      'Sibiu',
      'x1',
      'x2',
      'x3',
      'Verkenners doen verslag!',
      'Onze spionnen in',
      'Sibiu',
      'y1',
      'y2',
      'y3',
      'Verkenners doen verslag!',
      'Onze spionnen in',
      'Sibiu',
    ];
    const paired = counterparts(reference, other);
    expect(paired[3]).toBe('Verkenners doen verslag!');
    expect(paired[4]).toBe('Onze spionnen in');
    expect(paired[5]).toBeUndefined();
    expect(paired[1]).toBeUndefined();
  });
});

describe('sharedStretchPairs', () => {
  it('matches texts that occur in the same stretches, by their order there', () => {
    const anchors: [number, number][] = [
      [0, 0],
      [3, 3],
      [6, 6],
    ];
    const pairs = sharedStretchPairs(
      ['|', 'A', 'B', '|', 'A', 'B', '|'],
      ['|', 'a', 'b', '|', 'a', 'b', '|'],
      anchors
    );
    expect(pairs).toEqual([
      [1, 1],
      [2, 2],
      [4, 4],
      [5, 5],
    ]);
  });

  it('skips texts whose order within the stretches changes', () => {
    const anchors: [number, number][] = [
      [0, 0],
      [3, 3],
      [6, 6],
    ];
    expect(
      sharedStretchPairs(
        ['|', 'A', 'B', '|', 'B', 'A', '|'],
        ['|', 'a', 'b', '|', 'a', 'b', '|'],
        anchors
      )
    ).toEqual([]);
  });
});
