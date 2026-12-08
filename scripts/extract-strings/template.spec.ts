import { describe, expect, it } from 'vitest';

import {
  args,
  fragments,
  isCountyArg,
  parseTemplate,
  renderTemplate,
  retext,
  TemplateError,
} from './template';

describe('templates', () => {
  const lines = parseTemplate(
    "The storehouses of|{{county}}\nhave been ravaged by fire.\nWe've lost|{{count}}|sacks of our\ngrain!"
  );

  it('lists the fragments and values in reading order', () => {
    expect(fragments(lines)).toEqual([
      'The storehouses of',
      'have been ravaged by fire.',
      "We've lost",
      'sacks of our',
      'grain!',
    ]);
    expect(args(lines)).toEqual(['county', 'count']);
    expect(args(lines).map(isCountyArg)).toEqual([true, false]);
  });

  it('renders an i18next string: fragments joined by spaces, lines by line breaks', () => {
    expect(renderTemplate(lines)).toBe(
      "The storehouses of {{county}}\nhave been ravaged by fire.\nWe've lost {{count}} sacks of our\ngrain!"
    );
  });

  it('joins a fragment that starts with punctuation without a space', () => {
    expect(
      renderTemplate(parseTemplate('the barracks of|{{county}}|,|ok|. Now'))
    ).toBe('the barracks of {{county}}, ok. Now');
  });

  it('trims fragments, so stored padding does not leak into the catalog', () => {
    expect(renderTemplate(parseTemplate("  I'll defend you  "))).toBe(
      "I'll defend you"
    );
  });

  it('swaps in other fragments, keeping the lines and values', () => {
    const nl = retext(lines, [
      'De pakhuizen van',
      'zijn verwoest door vuur.',
      'We hebben',
      'zakken',
      'graan verloren!',
    ]);
    expect(renderTemplate(nl)).toBe(
      'De pakhuizen van {{county}}\nzijn verwoest door vuur.\nWe hebben {{count}} zakken\ngraan verloren!'
    );
  });

  it('rejects an empty fragment or a value inside a fragment', () => {
    expect(() => parseTemplate('a||b')).toThrow(TemplateError);
    expect(() => parseTemplate('lost {{count}} men')).toThrow(TemplateError);
  });
});
