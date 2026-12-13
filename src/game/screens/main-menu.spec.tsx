import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
