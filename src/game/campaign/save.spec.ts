import { describe, expect, it } from 'vitest';
import { hasAnySave, readSave, writeSave } from './save';
import type { GameState } from './state';

class MemStorage {
  m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  clear() {
    this.m.clear();
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('save games', () => {
  it('round-trips a game state through storage', () => {
    const st = new MemStorage() as unknown as Storage;
    expect(hasAnySave(st)).toBe(false);
    const state = { version: 1, week: 3, year: 1456 } as GameState;
    writeSave('2', 'My game', state, st);
    expect(readSave('2', st)?.state.week).toBe(3);
    expect(readSave('2', st)?.name).toBe('My game');
    // saves from before the architecture level start it at 1
    expect(readSave('2', st)?.state.architecture).toBe(1);
    expect(hasAnySave(st)).toBe(true);
  });
  it('ignores corrupt entries', () => {
    const st = new MemStorage() as unknown as Storage;
    st.setItem('drotr:save:1', '{oops');
    expect(readSave('1', st)).toBeNull();
  });
});
