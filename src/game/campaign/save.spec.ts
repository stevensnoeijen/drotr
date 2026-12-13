import { describe, expect, it, vi } from 'vitest';
import {
  hasAnySave,
  lastAutosaveAt,
  listSaves,
  migrateAutosave,
  nextFreeSlot,
  onAutosave,
  readAutosave,
  readSave,
  savedWhen,
  writeAutosave,
  writeSave,
} from './save';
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
  it('reads the damaged and ruined buildings of a save from before the damage counter', () => {
    const st = new MemStorage() as unknown as Storage;
    const counted = { total: 900, tiles: [[20, 25, 180]] };
    const old = {
      version: 1,
      week: 3,
      year: 1456,
      counties: [{ damage: { 0: 1, 2: 2 } }, {}, { damage: { 1: counted } }],
    } as unknown as GameState;
    writeSave('1', 'Old', old, st);
    const { counties } = readSave('1', st)!.state;
    expect(counties[0].damage).toEqual({
      0: { total: 0, tiles: [], legacy: 1 },
      2: { total: 0, tiles: [], legacy: 2 },
    });
    expect(counties[1].damage).toBeUndefined();
    expect(counties[2].damage).toEqual({ 1: counted });
  });
  it('tells the date and time a save was made', () => {
    expect(savedWhen(new Date(2026, 11, 12, 9, 5).toISOString())).toBe(
      '12 Dec 09:05'
    );
    expect(savedWhen('not a date')).toBe('');
  });
  it('ignores corrupt entries', () => {
    const st = new MemStorage() as unknown as Storage;
    st.setItem('drotr:save:1', '{oops');
    expect(readSave('1', st)).toBeNull();
  });
});

describe('the autosave in slot 0', () => {
  const st = () => new MemStorage() as unknown as Storage;
  const game = (week: number) =>
    ({ version: 1, week, year: 1462 }) as GameState;
  /** The week of each slot's save, null for an empty one. */
  const weeks = (s: Storage) => listSaves(s).map((x) => x?.state.week ?? null);
  const oldAutosave = (s: Storage, week: number) => {
    writeSave('auto', 'Week 9, 1462', game(week), s);
    return JSON.parse(s.getItem('drotr:save:auto')!) as { savedAt: string };
  };

  it('moves the old autosave into an empty slot 0 and removes it', () => {
    const s = st();
    const { savedAt } = oldAutosave(s, 9);
    migrateAutosave(s);
    expect(weeks(s)).toEqual([9, null, null, null, null, null, null, null]);
    expect(readSave('0', s)).toMatchObject({
      slot: '0',
      name: 'Week 9, 1462',
      savedAt,
    });
    expect(s.getItem('drotr:save:auto')).toBeNull();
  });

  it('first moves a manual save in slot 0 to the first free slot', () => {
    const s = st();
    writeSave('0', 'Mine', game(1), s);
    writeSave('1', 'Also mine', game(2), s);
    writeSave('3', 'And this', game(4), s);
    oldAutosave(s, 9);
    migrateAutosave(s);
    expect(weeks(s)).toEqual([9, 2, 1, 4, null, null, null, null]);
    expect(readSave('2', s)).toMatchObject({ slot: '2', name: 'Mine' });
    expect(s.getItem('drotr:save:auto')).toBeNull();
  });

  it('drops the old autosave when every slot is taken', () => {
    const s = st();
    for (let i = 0; i < 8; i++) writeSave(String(i), `Save ${i}`, game(i), s);
    oldAutosave(s, 9);
    migrateAutosave(s);
    expect(weeks(s)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(readSave('0', s)?.name).toBe('Save 0');
    expect(s.getItem('drotr:save:auto')).toBeNull();
  });

  it('migrates only once, and drops an unreadable old autosave', () => {
    const s = st();
    oldAutosave(s, 9);
    expect(readAutosave(s)?.state.week).toBe(9);
    writeSave('0', 'Later', game(10), s);
    migrateAutosave(s);
    expect(readAutosave(s)?.state.week).toBe(10);
    s.setItem('drotr:save:auto', '{oops');
    migrateAutosave(s);
    expect(weeks(s)[0]).toBe(10);
    expect(s.getItem('drotr:save:auto')).toBeNull();
  });

  it('keeps everything as it was when storage is full', () => {
    const s = st();
    writeSave('0', 'Mine', game(1), s);
    oldAutosave(s, 9);
    const set = s.setItem.bind(s);
    let writes = 0;
    s.setItem = (k: string, v: string) => {
      // The manual save moves; the autosave does not fit after it.
      if (++writes > 1) throw new Error('QuotaExceededError');
      set(k, v);
    };
    migrateAutosave(s);
    expect(weeks(s)).toEqual([1, null, null, null, null, null, null, null]);
    expect(s.getItem('drotr:save:auto')).not.toBeNull();
  });

  it('leaves slot 0 out of a manual save: the first empty slot after it, else slot 1', () => {
    const s = st();
    expect(nextFreeSlot(listSaves(s))).toBe(1);
    writeSave('0', 'Auto', game(1), s);
    writeSave('1', 'Mine', game(1), s);
    expect(nextFreeSlot(listSaves(s))).toBe(2);
    for (let i = 2; i < 8; i++) writeSave(String(i), 'Mine', game(1), s);
    expect(nextFreeSlot(listSaves(s))).toBe(1);
  });

  it('counts only the 8 slots as saves', () => {
    const s = st();
    oldAutosave(s, 9);
    expect(hasAnySave(s)).toBe(false);
    migrateAutosave(s);
    expect(hasAnySave(s)).toBe(true);
  });
});

describe('writing the autosave', () => {
  const st = () => new MemStorage() as unknown as Storage;
  const game = { version: 1, week: 4, year: 1462 } as GameState;

  it('writes slot 0 and tells the listeners when, until they stop listening', () => {
    const s = st();
    const heard: string[] = [];
    const stop = onAutosave((at) => heard.push(at));
    const save = writeAutosave('Week 4, 1462', game, s);
    expect(readSave('0', s)?.name).toBe('Week 4, 1462');
    expect(heard).toEqual([save!.savedAt]);
    expect(lastAutosaveAt()).toBe(save!.savedAt);
    stop();
    writeAutosave('Week 5, 1462', game, s);
    expect(heard).toHaveLength(1);
  });

  it('tells nobody when storage refuses the save', () => {
    const s = st();
    s.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    const before = lastAutosaveAt();
    const heard = vi.fn();
    const stop = onAutosave(heard);
    expect(writeAutosave('Week 4, 1462', game, s)).toBeNull();
    expect(heard).not.toHaveBeenCalled();
    expect(lastAutosaveAt()).toBe(before);
    stop();
  });
});
