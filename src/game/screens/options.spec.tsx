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
  /** Whether a change is shown back to the screen, as the app does. */
  let rerender = true;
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
            if (rerender) void render();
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
    applied = {
      sliders: [1, 2, 3, 4, 5, 6, 7],
      autosave: false,
      enhancedGraphics: true,
    };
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
      applied = {
        ...defaultSettings(),
        autosave: false,
        enhancedGraphics: true,
      };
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

  describe('the Enhanced graphics switch', () => {
    const enhanced = () =>
      host.querySelector<HTMLElement>(
        '[role="switch"][aria-label="Enhanced graphics"]'
      )!;

    it('is off by default, marked Beta, and OK keeps it on', async () => {
      await render();
      expect(enhanced().getAttribute('aria-checked')).toBe('false');
      expect(host.querySelector('[aria-label="Beta"]')).not.toBeNull();
      await act(async () => enhanced().click());
      expect(applied.enhancedGraphics).toBe(true);
      await press(OK);
      expect(loadSettings().enhancedGraphics).toBe(true);
    });

    it('is turned off by Default and put back by Cancel', async () => {
      applied = { ...defaultSettings(), enhancedGraphics: true };
      await render();
      await press(DEFAULT);
      expect(applied.enhancedGraphics).toBe(false);
      await press(CANCEL);
      expect(applied.enhancedGraphics).toBe(true);
    });
  });

  describe('the keys (button hotkeys of FUN_0045db60: Enter, Esc and D)', () => {
    // A key reaches the screen from the window, outside React's events: the app's re-render on each change
    // would be an act inside this one, and the screen keeps its own state anyway.
    beforeEach(() => {
      rerender = false;
    });
    afterEach(() => {
      rerender = true;
    });
    const press = (key: string, init: KeyboardEventInit = {}) =>
      act(async () => {
        dispatchEvent(
          new KeyboardEvent('keydown', { key, cancelable: true, ...init })
        );
      });

    it('keeps the changes on Enter, as OK does', async () => {
      await render();
      await sfxUp();
      await press('Enter');
      expect(loadSettings().sliders[0]).toBe(51);
      expect(go).toHaveBeenCalledWith('menu');
    });

    it('puts them back on Esc, as Cancel does', async () => {
      await render();
      await sfxUp();
      await press('Escape');
      expect(applied).toEqual(defaultSettings());
      expect(localStorage.getItem('drotr:settings')).toBeNull();
      expect(go).toHaveBeenCalledWith('menu');
    });

    it.each(['d', 'D'])(
      'returns to the defaults on %s, as Default does',
      async (k) => {
        applied = {
          sliders: [1, 2, 3, 4, 5, 6, 7],
          autosave: false,
          enhancedGraphics: true,
        };
        await render();
        await press(k);
        expect(applied).toEqual(defaultSettings());
        expect(go).not.toHaveBeenCalled();
      }
    );

    it('leaves a Ctrl chord and a held key alone', async () => {
      await render();
      await press('Enter', { ctrlKey: true });
      await press('d', { ctrlKey: true });
      await press('Escape', { repeat: true });
      expect(go).not.toHaveBeenCalled();
    });

    it('lets Enter flip the Autosave switch without taking OK', async () => {
      await render();
      await act(async () => {
        autosave().focus();
        autosave().dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
        );
      });
      expect(applied.autosave).toBe(false);
      expect(go).not.toHaveBeenCalled();
    });
  });
});
