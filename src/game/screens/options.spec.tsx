import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { defaultSettings, loadSettings, type Settings } from '../ui/settings';
import { Options } from './options';

// OK, Cancel and Default on the Options screen. Art is stubbed; its buttons
// are told apart by their row (OK 0xa6, Cancel 0xef, Default 0x138).
vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('../audio/sounds', () => ({
  audio: { play: () => undefined },
  SFX: {},
}));
vi.mock('../ui/art-button', () => ({
  ArtButton: ({ y, onClick }: { y: number; onClick: () => void }) => (
    <button data-testid={`button-${y}`} onClick={onClick} />
  ),
}));
vi.mock('../data/menu-layout', async () => {
  const { ENGLISH_MENU_LAYOUT } = await import('~/test/menu-layout-fixture');
  return { menuLayout: () => ENGLISH_MENU_LAYOUT };
});

const OK = 0xa6;
const CANCEL = 0xef;
const DEFAULT = 0x138;

describe('the Options screen', () => {
  let host: HTMLElement;
  let root: Root;
  /** The settings as the app holds them: every change on the screen applies at once. */
  let applied: Settings;
  const go = vi.fn();
  const render = () =>
    act(async () =>
      root.render(
        <Options
          art={{} as Art}
          gd={{} as GameData}
          go={go}
          settings={applied}
          onChange={(v) => {
            applied = v;
            void render();
          }}
        />
      )
    );
  const press = (y: number) =>
    act(async () =>
      host.querySelector<HTMLElement>(`[data-testid="button-${y}"]`)!.click()
    );
  /** Steps the SFX slider up by one with the keyboard. */
  const sfxUp = () =>
    act(async () => {
      host
        .querySelector('[aria-label="SFX"]')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
        );
    });

  const autosave = () =>
    host.querySelector<HTMLElement>('[role="switch"][aria-label="Autosave"]')!;
  const toggle = () => act(async () => autosave().click());

  beforeEach(() => {
    localStorage.clear();
    applied = defaultSettings();
    go.mockClear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('applies a change at once and keeps it with OK', async () => {
    await render();
    await sfxUp();
    expect(applied.sliders[0]).toBe(51);
    await press(OK);
    expect(loadSettings().sliders[0]).toBe(51);
    expect(go).toHaveBeenCalledWith('menu');
  });

  it('puts the settings back as they were with Cancel', async () => {
    await render();
    await sfxUp();
    await sfxUp();
    await press(CANCEL);
    expect(applied).toEqual(defaultSettings());
    expect(loadSettings()).toEqual(defaultSettings());
  });

  it('returns to the defaults with Default, kept only with OK', async () => {
    applied = { sliders: [1, 2, 3, 4, 5, 6, 7], autosave: false };
    await render();
    await press(DEFAULT);
    expect(applied).toEqual(defaultSettings());
    expect(go).not.toHaveBeenCalled();
    await press(OK);
    expect(loadSettings()).toEqual(defaultSettings());
  });

  describe('the Autosave switch', () => {
    it('is on by default, and OK keeps it off once switched off', async () => {
      await render();
      expect(autosave().getAttribute('aria-checked')).toBe('true');
      await toggle();
      expect(autosave().getAttribute('aria-checked')).toBe('false');
      expect(applied.autosave).toBe(false);
      await press(OK);
      expect(loadSettings().autosave).toBe(false);
    });

    it('is put back by Cancel, with the sliders untouched', async () => {
      await render();
      await sfxUp();
      await toggle();
      await press(CANCEL);
      expect(applied).toEqual(defaultSettings());
      expect(localStorage.getItem('drotr:settings')).toBeNull();
    });

    it('is turned back on by Default', async () => {
      applied = { ...defaultSettings(), autosave: false };
      await render();
      expect(autosave().getAttribute('aria-checked')).toBe('false');
      await press(DEFAULT);
      expect(autosave().getAttribute('aria-checked')).toBe('true');
      expect(applied.autosave).toBe(true);
    });

    it('toggles with Space and Enter', async () => {
      await render();
      const key = (k: string) =>
        act(async () => {
          autosave().dispatchEvent(
            new KeyboardEvent('keydown', { key: k, bubbles: true })
          );
        });
      await key(' ');
      expect(applied.autosave).toBe(false);
      await key('Enter');
      expect(applied.autosave).toBe(true);
      await key('a');
      expect(applied.autosave).toBe(true);
    });
  });
});
