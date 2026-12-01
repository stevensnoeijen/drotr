import { describe, expect, it } from 'vitest';

import { flowSpans } from './dialog';

const measure = (t: string) => t.length * 10;

describe('flowSpans', () => {
  it('joins words of one span on a line into one run', () => {
    expect(flowSpans([{ text: 'ab cd ef' }], 100, measure, 5)).toEqual([
      { span: 0, text: 'ab cd ef', x: 0, line: 0 },
    ]);
  });

  it('wraps at the width', () => {
    const runs = flowSpans([{ text: 'aaaa bbbb cccc' }], 95, measure, 5);
    expect(runs).toEqual([
      { span: 0, text: 'aaaa bbbb', x: 0, line: 0 },
      { span: 0, text: 'cccc', x: 0, line: 1 },
    ]);
  });

  it('places spans after each other, with a space only where the text has one', () => {
    const runs = flowSpans(
      [{ text: 'the game ' }, { text: 'Name', italic: true }, { text: ', by' }],
      1000,
      measure,
      5
    );
    expect(runs).toEqual([
      { span: 0, text: 'the game', x: 0, line: 0 },
      { span: 1, text: 'Name', x: 80, line: 0 },
      { span: 2, text: ', by', x: 120, line: 0 },
    ]);
  });
});
