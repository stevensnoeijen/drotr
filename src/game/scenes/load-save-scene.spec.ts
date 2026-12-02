import { Texture } from 'pixi.js';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { fakeCanvas2d } from '~/test/fake-canvas-2d';

import { readSave, writeSave } from '../campaign/save';
import type { GameState } from '../campaign/state';
import type { Art } from '../data/assets';
import { isDoubleClick, loadSaveScene, saveName } from './load-save-scene';

vi.mock('../audio/sounds', () => ({
  audio: { play: vi.fn() },
  SFX: { menuClick: 1 },
}));

const art = { texture: () => Texture.EMPTY } as unknown as Art;
const game = { version: 1, week: 3, year: 1476 } as unknown as GameState;
const key = (k: string) => new KeyboardEvent('keydown', { key: k });

describe('saveName', () => {
  it('names a save after its week', () => {
    expect(saveName(game)).toBe('Week 3, 1476');
    expect(saveName(null)).toBe('');
  });
});

describe('isDoubleClick', () => {
  it('needs a second click on the same slot soon after the first', () => {
    expect(isDoubleClick(null, 0, 100)).toBe(false);
    expect(isDoubleClick({ slot: 0, at: 100 }, 0, 400)).toBe(true);
    expect(isDoubleClick({ slot: 0, at: 100 }, 1, 400)).toBe(false);
    expect(isDoubleClick({ slot: 0, at: 100 }, 0, 700)).toBe(false);
  });
});

describe('loadSaveScene', () => {
  let restore = () => {};
  beforeAll(() => (restore = fakeCanvas2d()));
  afterAll(() => restore());
  afterEach(() => localStorage.clear());

  it('loads the selected slot', () => {
    writeSave('2', 'Third', game);
    const onLoad = vi.fn();
    const s = loadSaveScene({
      art,
      mode: 'load',
      game: null,
      onLoad,
      onClose: vi.fn(),
    });
    s.perform('ok'); // slot 0 is empty: OK is disabled
    expect(onLoad).not.toHaveBeenCalled();
    s.perform('slot:2');
    s.perform('ok');
    expect(onLoad).toHaveBeenCalledWith(game);
    s.destroy();
  });

  it('saves under the typed name and closes', () => {
    const onClose = vi.fn();
    const s = loadSaveScene({
      art,
      mode: 'save',
      game,
      onLoad: vi.fn(),
      onClose,
    });
    s.perform('slot:1');
    for (let i = 0; i < 20; i++) s.key(key('Backspace'));
    for (const ch of 'Siege') s.key(key(ch));
    expect(s.key(key('Enter'))).toBe(true);
    expect(readSave('1')?.name).toBe('Siege');
    expect(onClose).toHaveBeenCalled();
    s.destroy();
  });

  it('saves under the week when the name is left empty', () => {
    const s = loadSaveScene({
      art,
      mode: 'save',
      game,
      onLoad: vi.fn(),
      onClose: vi.fn(),
    });
    for (let i = 0; i < 20; i++) s.key(key('Backspace'));
    s.perform('ok');
    expect(readSave('0')?.name).toBe('Week 3, 1476');
    s.destroy();
  });
});
