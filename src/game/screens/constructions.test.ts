import { describe, expect, it } from 'vitest';
import { constructionsHidden } from './constructions';

describe('constructionsHidden', () => {
  it('shows our own county', () => {
    expect(constructionsHidden({ owner: 'player' })).toBe(false);
  });
  it('hides an enemy county without spy intel or without its map', () => {
    expect(constructionsHidden({ owner: 'sultan' })).toBe(true);
    expect(constructionsHidden({ owner: 'sultan', intel: {} })).toBe(true);
  });
  it('shows an enemy county once the spies sent a map', () => {
    expect(constructionsHidden({ owner: 'sultan', intel: { map: true } })).toBe(
      false
    );
  });
});
