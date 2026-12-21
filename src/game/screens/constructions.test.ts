import { describe, expect, it } from 'vitest';
import { constructionsHidden, litCastles } from './constructions';
import type { ConstructionOrder } from '../campaign/construction';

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

describe('litCastles', () => {
  const upgrade: ConstructionOrder = {
    kind: 0,
    style: 3,
    x: 10,
    y: 20,
    mode: 'upgrade',
    target: 2,
  };
  it('keeps the castle being upgraded lit while the job runs', () => {
    expect(litCastles([], upgrade).get(2)).toBe(upgrade);
  });
  it('lights nothing once the job is done', () => {
    expect(litCastles([]).size).toBe(0);
  });
  it('ignores a running build or repair job', () => {
    expect(litCastles([], { ...upgrade, mode: 'repair' }).size).toBe(0);
  });
});
