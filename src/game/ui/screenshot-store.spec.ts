import { describe, expect, it } from 'vitest';

import { downloadName } from './screenshot-store';

describe('downloadName', () => {
  it('is the local date and time the picture was taken', () => {
    const taken = new Date(2026, 11, 2, 9, 5, 7).getTime();
    expect(downloadName(taken)).toBe('Screenshot 2026-12-02 09-05-07.png');
  });
});
