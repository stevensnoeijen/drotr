import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readSave, writeSave } from './game/campaign/save';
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
    campClasses: [0, 0, 0, 0],
    neighbours: [],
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
  musicFor: () => null,
  councilVisits: () => () => 0,
  COUNCIL_TRACKS: [],
  SFX: {},
}));
vi.mock('./game/ui/cursor', () => ({ cursorCss: () => '' }));
vi.mock('./game/ui/art-image', () => ({ ArtImage: () => null }));
// The first art button on the Save screen is its OK.
vi.mock('./game/ui/art-button', () => ({
  ArtButton: ({ onClick }: { onClick: () => void }) => (
    <button data-testid="art-button" onClick={onClick} />
  ),
}));
vi.mock('./game/ui/text', () => ({
  FONT: 'serif',
  CELL: { normal: 15, small: 13 },
  textStyle: () => ({}),
  Txt: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('./game/screens/council', () => ({
  Council: () => <div data-testid="council" />,
}));

vi.mock('./game/screens/credits', () => ({
  Cinema: ({ names }: { names: string[] }) => (
    <div data-testid="cinema" data-names={names.join(',')} />
  ),
  Credits: () => <div data-testid="credits" />,
  Intro: () => <div data-testid="intro" />,
  introSeen: () => true,
}));

/** The battles started, in order; the Pixi battle itself is stubbed. */
const battles: { running: boolean; paused: boolean; settings?: number[] }[] =
  [];
/** The stored battle each started battle was given to go on from, in order. */
const resumed: unknown[] = [];
/** The battle for county 3 as it stands, with a unit on each side. */
const SNAPSHOT = {
  county: 3,
  units: [
    { kind: 0, side: 0, x: 100, y: 120, hp: 40, dir: 2 },
    { kind: 1, side: 1, x: 300, y: 320, hp: 55, dir: 6 },
  ],
  camera: { x: 0, y: 0, scale: 1 },
  fog: '',
  elapsed: 42,
};
vi.mock('./game/battle/battle', () => ({
  startBattle: (
    _host: unknown,
    _art: unknown,
    _gd: unknown,
    opts: { resume?: unknown }
  ) => {
    const b: (typeof battles)[number] = { running: true, paused: false };
    battles.push(b);
    resumed.push(opts.resume);
    return Promise.resolve({
      snapshot: () => SNAPSHOT,
      setEnhancedGraphics: () => undefined,
      setSettings: (...v: number[]) => {
        b.settings = v;
      },
      setPaused: (p: boolean) => {
        b.paused = p;
      },
      keyPaused: () => false,
      destroy: () => {
        b.running = false;
      },
    });
  },
}));
const battleGame = () =>
  game({
    counties: GD.counties.map(() => ({ owner: 'player' })),
    battles: [
      { county: 3, from: 2, attacker: 'sultan', attackers: {}, defenders: {} },
    ],
  } as unknown as Partial<GameState>);
vi.mock('./game/campaign/state', async (original) => ({
  ...(await original<typeof import('./game/campaign/state')>()),
  newGame: () => battleGame(),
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
    battles.length = 0;
    resumed.length = 0;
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
    writeSave('0', 'Week 3, 1462', game());
    await start('/?screen=menu');
    expect(saveDisabled()).toBe('true');
    await click('menu-0');
    await click('engage-0');
    expect(byId('council')).toBeTruthy();
  });

  it('continues an autosave from before slot 0 held it, which moves there', async () => {
    writeSave('auto', 'Week 3, 1462', game());
    await start('/?screen=menu');
    expect(localStorage.getItem('drotr:save:auto')).toBeNull();
    expect(readSave('0')?.name).toBe('Week 3, 1462');
    await click('menu-0');
    await click('engage-0');
    expect(byId('council')).toBeTruthy();
  });

  it('autosaves a new game into slot 0, but not with the Autosave option off', async () => {
    await start('/?screen=menu');
    await click('menu-0');
    await flush();
    expect(readSave('0')?.state.week).toBe(3);
    expect(byId('autosave-indicator')).toBeTruthy();
    act(() => root.unmount());
    localStorage.clear();
    localStorage.setItem(
      'drotr:settings',
      JSON.stringify({ sliders: [50, 50, 50, 97, 50, 50, 50], autosave: false })
    );
    await start('/?screen=menu');
    await click('menu-0');
    await flush();
    expect(byId('autosave-indicator')).toBeNull();
    await esc();
    expect(byId('menu-0')).toBeTruthy();
    expect(localStorage.getItem('drotr:save:0')).toBeNull();
  });

  it('shows the autosave hourglass in the council, not on the menu', async () => {
    writeSave('0', 'Week 3, 1462', game());
    await start('/?screen=council');
    expect(byId('autosave-indicator')).toBeTruthy();
    await esc();
    expect(byId('autosave-indicator')).toBeNull();
  });

  it('opens the main menu with Esc in the council, with Save enabled for the game continued', async () => {
    writeSave('0', 'Week 3, 1462', game());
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
    writeSave('0', 'Week 3, 1462', game());
    await start('/?screen=council');
    await esc();
    expect(saveDisabled()).toBe('false');
  });

  it('has Save disabled again once the game is over', async () => {
    writeSave('0', 'Week 9, 1462', game({ outcome: 'lost' }));
    await start('/?screen=council');
    await esc();
    expect(byId('menu-2')).toBeTruthy();
    expect(saveDisabled()).toBe('true');
  });

  it('starts a new game without asking once the game is lost', async () => {
    writeSave('0', 'Week 9, 1462', game({ outcome: 'lost' }));
    await start('/?screen=council');
    await esc();
    await click('menu-0');
    expect(byId('engage-0')).toBeNull();
    expect(byId('menu-0')).toBeNull();
  });

  describe('with a battle behind the menu', () => {
    const battleInMenu = async () => {
      writeSave('0', 'Battle', battleGame());
      await start('/?screen=battle');
      await flush();
      await esc();
      expect(battles).toEqual([{ running: true, paused: true }]);
    };

    it('continues that same battle', async () => {
      await battleInMenu();
      expect(saveDisabled()).toBe('false');
      await click('menu-0');
      await click('engage-0');
      expect(battles).toEqual([{ running: true, paused: false }]);
      expect(byId('menu-0')).toBeNull();
    });

    it.each([
      ['Load', 1],
      ['Save', 2],
      ['Introduction', 3],
      ['Options', 4],
      ['Credits', 5],
    ])('keeps it paused while %s is open', async (_, item) => {
      await battleInMenu();
      await click(`menu-${item}`);
      expect(byId('menu-0')).toBeNull();
      expect(battles).toEqual([{ running: true, paused: true }]);
    });

    it('drops it for a new game', async () => {
      await battleInMenu();
      await click('menu-0');
      await click('engage-1');
      await flush();
      expect(battles).toEqual([
        { running: false, paused: true },
        { running: true, paused: false },
      ]);
    });

    /** Picks a slot on the Load screen and loads it with a double-click. */
    const openSlot = async (n: number) => {
      await click(`slot-${n}`);
      await act(async () => {
        byId(`slot-${n}`)!.dispatchEvent(
          new MouseEvent('dblclick', { bubbles: true })
        );
      });
    };

    it('drops it for a loaded game, whether that is in a battle or in the council', async () => {
      await battleInMenu();
      writeSave('0', 'In a battle', battleGame());
      writeSave('1', 'In the council', game());
      await click('menu-1');
      await openSlot(0);
      await flush();
      expect(battles.map((b) => b.running)).toEqual([false, true]);
      await esc();
      await click('menu-1');
      await openSlot(1);
      expect(battles.map((b) => b.running)).toEqual([false, false]);
      expect(byId('council')).toBeTruthy();
    });

    // The original's Save writes the mode to go back to (0x46ff58, battle mode
    // here) and every unit record, and its Load returns to that mode
    // (FUN_00416880, FUN_0041f1c0 → FUN_0041f180): a save made in a battle
    // loads back into that battle as it stood.
    it('saves a defence against a Sultan attack, and loading it goes on with that battle', async () => {
      await battleInMenu();
      expect(saveDisabled()).toBe('false');
      await click('menu-2');
      await click('art-button');
      const saved = readSave('1');
      expect(saved?.state.battles[0]).toMatchObject({
        county: 3,
        attacker: 'sultan',
      });
      expect(saved?.state.battleSnapshot).toEqual(SNAPSHOT);

      await click('menu-1');
      await openSlot(1);
      await flush();
      expect(battles.map((b) => b.running)).toEqual([false, true]);
      expect(resumed).toEqual([undefined, SNAPSHOT]);
      expect(byId('menu-0')).toBeNull();
    });
  });
  describe('films of the game played before', () => {
    /** An autosave in the middle of a battle for county 5, which the Sultan holds in it. */
    const before = () =>
      writeSave(
        '0',
        'Battle',
        game({
          counties: GD.counties.map(() => ({ owner: 'sultan' })),
          battles: [
            {
              county: 5,
              from: 4,
              attacker: 'sultan',
              defender: 'player',
              attackers: {},
              defenders: {},
            },
          ],
        } as unknown as Partial<GameState>)
      );

    it('play none when Esc leaves the battle of a new game', async () => {
      before();
      await start('/?screen=menu');
      await click('menu-0');
      await click('engage-1');
      await flush();
      await esc();
      expect(byId('menu-0')).toBeTruthy();
      expect(byId('cinema')).toBeNull();
    });

    it('play none when Esc leaves the battle of a loaded game', async () => {
      before();
      writeSave('1', 'Another battle', battleGame());
      await start('/?screen=menu');
      await click('menu-1');
      await click('slot-1');
      await act(async () => {
        byId('slot-1')!.dispatchEvent(
          new MouseEvent('dblclick', { bubbles: true })
        );
      });
      await flush();
      await esc();
      expect(byId('menu-0')).toBeTruthy();
      expect(byId('cinema')).toBeNull();
    });
  });
  describe('leaving the page', () => {
    /** Whether the browser would ask before the tab closes or reloads. */
    const asks = () => {
      const e = new Event('beforeunload', { cancelable: true });
      dispatchEvent(e);
      return e.defaultPrevented;
    };

    it('does not ask before a game is started', async () => {
      writeSave('0', 'Week 3, 1462', game());
      await start('/?screen=menu');
      expect(asks()).toBe(false);
    });

    it('asks while a battle is played, and not right after a Save', async () => {
      await start('/?screen=menu');
      await click('menu-0');
      await flush();
      expect(asks()).toBe(true);
      await esc();
      await click('menu-2');
      await click('art-button');
      expect(byId('menu-0')).toBeTruthy();
      expect(asks()).toBe(false);
      // Going on with the battle is progress again.
      await click('menu-0');
      await click('engage-0');
      expect(asks()).toBe(true);
    });
  });
});
