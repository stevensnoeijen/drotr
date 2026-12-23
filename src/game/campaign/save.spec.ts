import { describe, expect, it, vi } from 'vitest';
import {
  freeAutosaveSlot,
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
import { resumable } from '../battle/snapshot';
import { inBattle, type GameState } from './state';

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
  it('reads the veterans and mean health of a save from before each unit kept its own', () => {
    const st = new MemStorage() as unknown as Storage;
    const old = {
      version: 1,
      week: 3,
      year: 1456,
      counties: [{ army: { 0: 2 }, veterans: { 0: 1 }, health: 0.5 }],
    } as unknown as GameState;
    writeSave('1', 'Old', old, st);
    const [county] = readSave('1', st)!.state.counties;
    expect(county).toEqual({
      army: { 0: 2 },
      conditions: { 0: [{ hp: 0.5, blows: 16 }, { hp: 0.5 }] },
    });
  });
  it('keeps a defence against a Sultan attack with its battle as it stands', () => {
    // As in the original (FUN_00416880 writes the mode to go back to and every
    // unit record), a save made in a battle loads back into that battle.
    const st = new MemStorage() as unknown as Storage;
    const battleSnapshot = {
      county: 3,
      units: [
        { kind: 0, side: 0 as const, x: 100, y: 120, hp: 40, dir: 2 },
        { kind: 1, side: 1 as const, x: 300, y: 320, hp: 55, dir: 6 },
      ],
      corpses: [{ kind: 1, side: 1 as const, x: 280, y: 300, dir: 4 }],
      camera: { x: 64, y: 32, scale: 1 },
      fog: 'AQID',
      elapsed: 42,
      gates: [true, false],
      structures: [[20, 25, 180]] as [number, number, number][],
    };
    const state = {
      version: 1,
      week: 5,
      year: 1462,
      counties: [],
      battles: [
        {
          county: 3,
          from: 2,
          attacker: 'sultan',
          defender: 'player',
          attackers: { 1: 4 },
          defenders: { 0: 3 },
        },
      ],
      orders: [],
      log: [],
      battleSnapshot,
    } as unknown as GameState;
    expect(writeSave('1', 'Battle, week 5, 1462', state, st)).not.toBeNull();
    const loaded = readSave('1', st)!.state;
    expect(inBattle(loaded)).toBe(true);
    expect(loaded.battles).toEqual(state.battles);
    expect(loaded.battleSnapshot).toEqual(battleSnapshot);
    expect(resumable(loaded.battleSnapshot!)).toBe(true);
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

describe('slot 0 with the Autosave option', () => {
  const g = { version: 1, week: 1, year: 1462 } as unknown as GameState;
  it('moves a manual save out of slot 0 when the autosave needs it', () => {
    const st = new MemStorage() as unknown as Storage;
    writeSave('0', 'mine', g, st, true);
    writeSave('1', 'other', g, st, true);
    expect(freeAutosaveSlot(st)).toBe(true);
    expect(readSave('0', st)).toBeNull();
    expect(readSave('2', st)).toMatchObject({ slot: '2', name: 'mine' });
    expect(readSave('1', st)?.name).toBe('other');
  });
  it('keeps a manual save in slot 0 when no slot is free, and skips the autosave', () => {
    const st = new MemStorage() as unknown as Storage;
    for (let i = 0; i < 8; i++) writeSave(String(i), `s${i}`, g, st, true);
    expect(writeAutosave('auto', g, st)).toBeNull();
    expect(readSave('0', st)?.name).toBe('s0');
  });
  it('leaves an autosave in slot 0 where it is', () => {
    const st = new MemStorage() as unknown as Storage;
    writeAutosave('auto', g, st);
    expect(freeAutosaveSlot(st)).toBe(true);
    expect(readSave('0', st)?.name).toBe('auto');
  });
});
