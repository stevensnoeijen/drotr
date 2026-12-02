import { Texture } from 'pixi.js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import { DEFAULT_SETTINGS, loadSettings } from '../ui/settings';
import { optionsScene } from './options-scene';

vi.mock('../audio/sounds', () => ({
  audio: { play: vi.fn() },
  SFX: { menuClick: 1 },
}));

const art = { texture: () => Texture.EMPTY } as unknown as Art;
const start = [10, 20, 30, 40, 50, 60, 70];

describe('optionsScene', () => {
  afterEach(() => localStorage.clear());

  it('previews the defaults, and Cancel puts the old settings back unsaved', () => {
    const onChange = vi.fn();
    const onClose = vi.fn();
    const s = optionsScene({ art, settings: start, onChange, onClose });
    s.perform('default');
    expect(onChange).toHaveBeenLastCalledWith(DEFAULT_SETTINGS);
    s.perform('cancel');
    expect(onChange).toHaveBeenLastCalledWith(start);
    expect(onClose).toHaveBeenCalled();
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    s.destroy();
  });

  it('saves the values on OK', () => {
    const s = optionsScene({
      art,
      settings: start,
      onChange: vi.fn(),
      onClose: vi.fn(),
    });
    s.perform('ok');
    expect(loadSettings()).toEqual(start);
    s.destroy();
  });
});
