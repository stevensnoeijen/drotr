import { describe, expect, it } from 'vitest';
import { accountsLines } from './council';

const W = 155;

describe('accountsLines', () => {
  it('wraps a long line the remake wrote itself into lines that fit the column', () => {
    const long =
      "Anno Domini 1476. All Wallachia bows to the Sultan. Vlad's army stands before the castle of Fagaras.";
    const lines = accountsLines({ title: 'Accounts', lines: [long] }, W);
    expect(lines[0]).toBe('Accounts');
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.slice(1).join(' ')).toBe(long);
  });

  it('keeps the lines that already fit, as the EXE breaks them', () => {
    const lines = accountsLines(
      { title: 'Accounts', lines: ['A short', 'two lines', '.'] },
      W
    );
    expect(lines).toEqual(['Accounts', 'A short', 'two lines.']);
  });
});
