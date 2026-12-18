import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TEST_SCENARIOS } from './game/scenarios/test-scenarios';

// The scenarios flow of the app shell: Load screen -> scenario -> back to the
// Load screen. The canvas-drawn pieces and the heavy screens are stubbed; the
// real screens and the real Pixi battle are not exercised here.
const GD = {
  startYear: 1462,
  counties: Array.from({ length: 12 }, (_, id) => ({
    id,
    name: `County ${id}`,
    camps: [],
    campClasses: [0, 0, 0, 0],
  })),
  buildings: [],
};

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
  musicFor: () => null,
  councilVisits: () => () => 0,
  COUNCIL_TRACKS: [],
  SFX: {},
}));
vi.mock('./game/ui/cursor', () => ({ cursorCss: () => '' }));
vi.mock('./game/ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('./game/ui/art-button', () => ({ ArtButton: () => null }));
vi.mock('./game/ui/text', () => ({
  FONT: 'serif',
  CELL: { normal: 15, small: 13 },
  textStyle: () => ({}),
  Txt: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./game/screens/council', () => ({
  Council: ({
    game,
    go,
  }: {
    game: { counties: { owner: string }[]; battles: unknown[] };
    go: (s: string) => void;
  }) => (
    <div data-testid="council">
      owner:{game.counties[3].owner} battles:{game.battles.length}
      <button onClick={() => go('menu')}>leave</button>
    </div>
  ),
}));
vi.mock('./game/screens/credits', () => ({
  introSeen: () => true,
  Intro: () => null,
  Credits: () => null,
  Cinema: ({ names, onDone }: { names: string[]; onDone: () => void }) => (
    <button data-testid="cinema" onClick={onDone}>
      {names.join()}
    </button>
  ),
}));
vi.mock('./game/screens/test-battle-screen', () => ({
  TestBattleScreen: ({
    scenario,
    onDone,
  }: {
    scenario: { id: string };
    onDone: (won: boolean) => void;
  }) => (
    <div data-testid="test-battle">
      {scenario.id}
      <button onClick={() => onDone(false)}>done</button>
    </div>
  ),
}));

describe('test scenarios from the Load screen', () => {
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
  const start = async (flag = 'true') => {
    // The app reads the flag when it loads, as the bundler does at build time.
    vi.stubEnv('VITE_TEST_SCENARIOS', flag);
    vi.resetModules();
    const { App } = await import('./app');
    history.replaceState(null, '', '/?screen=load');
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
    vi.unstubAllEnvs();
    history.replaceState(null, '', '/');
  });

  it('lists every scenario under the Test scenarios entry', async () => {
    await start();
    expect(byId('scenario-test-council')).toBeNull();
    await click('test-scenarios');
    for (const s of TEST_SCENARIOS)
      expect(byId(`scenario-${s.id}`)).toBeTruthy();
  });

  it.each(TEST_SCENARIOS.filter((s) => s.type === 'battle'))(
    'starts $id, plays its film and returns to the Load screen',
    async (s) => {
      await start();
      await click('test-scenarios');
      await click(`scenario-${s.id}`);
      expect(byId('test-battle')?.textContent).toContain(s.id);
      await act(async () =>
        host
          .querySelector<HTMLElement>('[data-testid="test-battle"] button')!
          .click()
      );
      expect(byId('test-battle')).toBeNull();
      // The film of the battle just lost comes first.
      expect(byId('cinema')?.textContent).toBe(
        s.playerAttacks ? 'hang' : 'tower'
      );
      expect(byId('test-scenarios')).toBeNull();
      await click('cinema');
      expect(byId('test-scenarios')).toBeTruthy();
    }
  );

  it('opens the council of a county we hold, with Esc to the main menu and Continue back, never saved', async () => {
    await start();
    await click('test-scenarios');
    await click('scenario-test-council');
    expect(byId('council')?.textContent).toContain('owner:player battles:0');
    await act(async () =>
      host.querySelector<HTMLElement>('[data-testid="council"] button')!.click()
    );
    expect(byId('council')).toBeNull();
    expect(byId('menu-2')?.getAttribute('aria-disabled')).toBe('true');
    await click('menu-0');
    await click('engage-0');
    expect(byId('council')?.textContent).toContain('owner:player battles:0');
    await act(async () =>
      host.querySelector<HTMLElement>('[data-testid="council"] button')!.click()
    );
    await click('menu-1');
    expect(byId('test-scenarios')).toBeTruthy();
    expect(localStorage.length).toBe(0);
  });

  it('shows no autosave hourglass in a council scenario, even with an autosave around', async () => {
    localStorage.setItem(
      'drotr:save:0',
      JSON.stringify({
        slot: '0',
        name: 'Week 3, 1462',
        savedAt: new Date().toISOString(),
        state: {
          version: 1,
          week: 3,
          year: 1462,
          counties: GD.counties.map(() => ({ owner: 'player' })),
          battles: [],
          orders: [],
          log: [],
        },
      })
    );
    await start();
    await click('test-scenarios');
    await click('scenario-test-council');
    expect(byId('council')).toBeTruthy();
    expect(byId('autosave-indicator')).toBeNull();
  });

  it('hides the entry where test scenarios are off', async () => {
    await start('');
    expect(byId('test-scenarios')).toBeNull();
  });
});
