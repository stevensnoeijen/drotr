import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { writeSave } from '../campaign/save';
import { MainMenu } from './main-menu';

vi.mock('../data/menu-layout', async () => {
  const { ENGLISH_MENU_LAYOUT } =
    await import('../../test/menu-layout-fixture');
  return {
    loadMenuLayout: () => Promise.resolve(),
    menuLayout: () => ENGLISH_MENU_LAYOUT,
  };
});
vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('../ui/language-picker', () => ({ LanguagePicker: () => null }));
vi.mock('../audio/sounds', () => ({
  audio: { play: () => undefined },
  SFX: {},
}));

describe('main menu build info', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('shows the build git hash and build time', async () => {
    await act(async () =>
      root.render(
        <MainMenu
          art={{} as never}
          go={() => undefined}
          hasGame={false}
          canSave={false}
          onNew={() => undefined}
          onContinue={() => undefined}
        />
      )
    );
    const info = host.querySelector('[data-testid="build-info"]');
    expect(info?.textContent).toBe(`${__BUILD_GIT_HASH__} · ${__BUILD_TIME__}`);
    expect(__BUILD_TIME__).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(__BUILD_GIT_HASH__).toMatch(/^([0-9a-f]{4,}|unknown)$/);
  });
});

describe('main menu keys', () => {
  let host: HTMLDivElement;
  let root: Root;
  const go = vi.fn();
  const onNew = vi.fn();
  const onContinue = vi.fn();
  const render = (props: { hasGame?: boolean; canSave?: boolean } = {}) =>
    act(async () =>
      root.render(
        <MainMenu
          art={{} as never}
          go={go}
          hasGame={props.hasGame ?? false}
          canSave={props.canSave ?? false}
          onNew={onNew}
          onContinue={onContinue}
        />
      )
    );
  const press = (key: string, init: KeyboardEventInit = {}) =>
    act(async () => {
      dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true, ...init })
      );
    });
  const confirm = vi.fn(() => false);

  beforeEach(() => {
    localStorage.clear();
    go.mockClear();
    onNew.mockClear();
    onContinue.mockClear();
    confirm.mockClear();
    vi.stubGlobal('confirm', confirm);
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  it('starts on the first item, which Enter and Space take', async () => {
    await render();
    await press('Enter');
    expect(onNew).toHaveBeenCalledTimes(1);
    await press(' ');
    expect(onNew).toHaveBeenCalledTimes(2);
  });

  it('steps with the arrows and Tab, skipping Load and Save while they are greyed out', async () => {
    await render();
    await press('ArrowDown');
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('intro');
    await press('ArrowDown');
    await press('Tab');
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('credits');
    await press('Tab', { shiftKey: true });
    await press('ArrowUp');
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('intro');
  });

  it('goes to Load and Save once they can be used', async () => {
    writeSave('1', 'Mine', { version: 1 } as never);
    await render({ canSave: true });
    await press('ArrowDown');
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('load');
    await press('ArrowDown');
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('save');
  });

  it('only selects with a letter: E L S I O C X, and Enter takes it', async () => {
    await render();
    await press('o');
    expect(go).not.toHaveBeenCalled();
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('options');
    await press('C');
    await press('Enter');
    expect(go).toHaveBeenLastCalledWith('credits');
    await press('e');
    await press('Enter');
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('does not select a greyed-out item by its letter', async () => {
    await render();
    await press('l');
    await press('Enter');
    expect(go).not.toHaveBeenCalled();
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it('jumps with Home and End, and Esc selects Exit without taking it', async () => {
    await render();
    await press('End');
    await press('Enter');
    expect(confirm).toHaveBeenCalledTimes(1);
    await press('Home');
    await press('Enter');
    expect(onNew).toHaveBeenCalledTimes(1);
    await press('Escape');
    expect(confirm).toHaveBeenCalledTimes(1);
    await press('Enter');
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it('leaves the browser’s own shortcuts, and a held key, alone', async () => {
    await render();
    await press('o');
    await press('Enter', { repeat: true });
    await press('Enter', { ctrlKey: true });
    expect(go).not.toHaveBeenCalled();
  });

  describe('the Engage dialog', () => {
    beforeEach(async () => {
      await render({ hasGame: true });
      await press('Enter');
    });
    const dialog = () => host.querySelector('[data-testid="engage-0"]');

    it('is on Continue to start with, and Enter takes it', async () => {
      expect(dialog()).toBeTruthy();
      await press('Enter');
      expect(onContinue).toHaveBeenCalledTimes(1);
      expect(dialog()).toBeNull();
    });

    it('steps to New game and Cancel, not past them', async () => {
      await press('ArrowDown');
      await press('Enter');
      expect(onNew).toHaveBeenCalledTimes(1);
    });

    it('takes Cancel on Esc, or End, back to the menu', async () => {
      await press('Escape');
      expect(dialog()).toBeNull();
      expect(onContinue).not.toHaveBeenCalled();
      expect(onNew).not.toHaveBeenCalled();
      await press('Enter');
      expect(dialog()).toBeTruthy();
      await press('End');
      await press(' ');
      expect(dialog()).toBeNull();
      expect(onContinue).not.toHaveBeenCalled();
    });

    it('keeps the keys from the menu behind it', async () => {
      await press('x');
      await press('End');
      expect(confirm).not.toHaveBeenCalled();
    });
  });
});
