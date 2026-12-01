import { describe, expect, it } from 'vitest';

import { editText } from './text-field';

describe('editText', () => {
  it('appends printable characters up to the maximum length', () => {
    expect(editText('ab', 'c', 3)).toEqual({
      value: 'abc',
      submit: false,
      used: true,
    });
    expect(editText('abc', 'd', 3).value).toBe('abc');
    expect(editText('', ' ', 3).value).toBe(' ');
  });

  it('deletes with Backspace and submits with Enter', () => {
    expect(editText('ab', 'Backspace', 3).value).toBe('a');
    expect(editText('', 'Backspace', 3).value).toBe('');
    expect(editText('ab', 'Enter', 3)).toEqual({
      value: 'ab',
      submit: true,
      used: true,
    });
  });

  it('leaves other keys alone', () => {
    expect(editText('ab', 'ArrowLeft', 3)).toEqual({
      value: 'ab',
      submit: false,
      used: false,
    });
    expect(editText('ab', 'Shift', 3).used).toBe(false);
  });
});
