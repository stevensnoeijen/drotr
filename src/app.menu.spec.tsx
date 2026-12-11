import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { writeSave } from './game/campaign/save';
import type { GameState } from './game/campaign/state';

// Esc in the council opens the main menu, and its Save item is enabled only
// for a game played since the page opened. The art, the canvas text and the
// heavy screens are stubbed.
const GD = {
  startYear: 1462,
  counties: Array.from({ length: 12 }, (_, id) => ({
    id,
    name: `County ${id}`,
    camps: [],
  })),
  buildings: [],
};
const game = (extra: Partial<GameState> = {}) =>
  ({
    version: 1,
    week: 3,
    year: 1462,
    counties: [],
    battles: [],
    orders: [],
    log: [],
    ...extra,
  }) as unknown as GameState;

vi.mock('./game/data/assets', () => ({
  assetUrl: (relative: string) => `/assets/${relative}`,
  loadAssetManifest: () => Promise.resolve(),
  loadArt: () => Promise.resolve({}),
  assetLanguage: () => 'en',
  setAssetLanguage: () => undefined,
}));
vi.mock('./game/data/menu-layout', async () => {
  const { ENGLISH_MENU_LAYOUT } = await import('./test/menu-layout-fixture');
  return {
    loadMenuLayout: () => Promise.resolve(),
    menuLayout: () => ENGLISH_MENU_LAYOUT,
  };
});
vi.mock('./game/audio/sounds', () => ({
  audio: {
    setVolumes: () => undefined,
    stopMusic: () => undefined,
    playMusic: () => undefined,
    play: () => undefined,
    forgetSounds: () => undefined,
  },
  battleTrack: () => 0,
  COUNCIL_TRACKS: [],
  SFX: {},
}));
vi.mock('./game/ui/cursor', () => ({ cursorCss: () => '' }));
vi.mock('./game/ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('./game/ui/art-button', () => ({ ArtButton: () => null }));
vi.mock('./game/ui/text', () => ({
  FONT: 'serif',
  textStyle: () => ({}),
  Txt: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./game/screens/council', () => ({
  Council: () => <div data-testid="council" />,
}));

describe('Esc in the council and the main menu Save item', () => {
  let host: HTMLElement;
  let root: Root;
  const flush = () =>
    act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  const byId = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = (id: string) => {
    const el = byId(id);
    if (!el) throw new Error(`no ${id} on the screen`);
    return act(async () => el.click());
  };
  const esc = () =>
    act(async () => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
  const saveDisabled = () => byId('menu-2')!.getAttribute('aria-disabled');
  const start = async (url: string) => {
    history.replaceState(null, '', url);
    const { App } = await import('./app');
    root = createRoot(host);
    await act(async () => root.render(<App />));
    await flush();
  };

  beforeEach(() => {
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(GD))))
    );
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.resolve({});
        }
      }
    );
    Object.defineProperty(document, 'fonts', {
      value: { add: () => undefined },
      configurable: true,
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
    history.replaceState(null, '', '/');
  });

  it('has Save disabled on a fresh page, with no autosave', async () => {
    await start('/?screen=menu');
    expect(saveDisabled()).toBe('true');
  });

  it('has Save disabled on a fresh page with an autosave, which can still be continued', async () => {
    writeSave('auto', 'Week 3, 1462', game());
    await start('/?screen=menu');
    expect(saveDisabled()).toBe('true');
    await click('menu-0');
    await click('engage-0');
    expect(byId('council')).toBeTruthy();
  });

  it('opens the main menu with Esc in the council, with Save enabled for the game continued', async () => {
    writeSave('auto', 'Week 3, 1462', game());
    await start('/?screen=menu');
    await click('menu-0');
    await click('engage-0');
    await esc();
    expect(byId('council')).toBeNull();
    expect(saveDisabled()).toBe('false');
    // Continue goes back to the same game.
    await click('menu-0');
    await click('engage-0');
    expect(byId('council')).toBeTruthy();
  });

  it('counts a council opened straight from the URL as a game being played', async () => {
    writeSave('auto', 'Week 3, 1462', game());
    await start('/?screen=council');
    await esc();
    expect(saveDisabled()).toBe('false');
  });

  it('has Save disabled again once the game is over', async () => {
    writeSave('auto', 'Week 9, 1462', game({ outcome: 'lost' }));
    await start('/?screen=council');
    await esc();
    expect(byId('menu-2')).toBeTruthy();
    expect(saveDisabled()).toBe('true');
  });
});
