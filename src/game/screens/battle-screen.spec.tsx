import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BattleResult } from '../battle/battle';
import type { BattleSnapshot, GameState } from '../campaign/state';
import { BattleScreen } from './battle-screen';
import { TestBattleScreen } from './test-battle-screen';

// Esc in a battle stores it as it stands and goes to the main menu. The Pixi
// battle itself is stubbed.
const snapshot = {
  county: 3,
  units: [0, 1].map((side) => ({ kind: 0, side, x: 0, y: 0, hp: 1, dir: 0 })),
  corpses: [],
} as unknown as BattleSnapshot;
const started: {
  setup: {
    resume?: BattleSnapshot;
    visit?: boolean;
    player?: object;
    enemy?: object;
    canLeave?: boolean;
    fog?: string;
    positions?: unknown[];
    conditions?: unknown[];
    onRaise?: (track: 'armament' | 'architecture') => void;
    onHelp?: () => void;
  };
  done: (r: BattleResult) => void;
  askRetreat: () => void;
  retreats: number;
  paused: boolean[];
  /** The PAUSE key holds the battle. */
  keyPaused: boolean;
  destroyed: boolean;
}[] = [];
vi.mock('../battle/battle', () => ({
  startBattle: (
    _el: unknown,
    _art: unknown,
    _gd: unknown,
    setup: { resume?: BattleSnapshot },
    done: (r: BattleResult) => void,
    askRetreat: () => void
  ) => {
    const b = {
      setup,
      done,
      askRetreat,
      retreats: 0,
      paused: [] as boolean[],
      keyPaused: false,
      destroyed: false,
    };
    started.push(b);
    return Promise.resolve({
      snapshot: () => snapshot,
      setSettings: () => undefined,
      setEnhancedGraphics: () => undefined,
      setPaused: (p: boolean) => b.paused.push(p),
      keyPaused: () => b.keyPaused,
      askRetreat,
      retreat: () => {
        b.retreats++;
      },
      destroy: () => {
        b.destroyed = true;
      },
    });
  },
}));
vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));
// The help screen has its own tests; here it is a marker with a way to close it.
vi.mock('./help-screen', () => ({
  HelpStage: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  HelpScreen: ({ onClose }: { onClose: () => void }) => (
    <button data-testid="help" onClick={onClose} />
  ),
}));
const won: BattleResult = {
  winner: 0,
  survivors: [{}, {}],
  conditions: [undefined, undefined],
  damage: {},
  positions: [],
} satisfies BattleResult;
/** What each battle handed to the campaign after it: its last argument, the aftermath. */
const aftermaths: unknown[] = [];
vi.mock('../campaign/state', async (original) => ({
  ...(await original<object>()),
  applyBattle: (_gd: unknown, g: object, ...rest: unknown[]) => {
    aftermaths.push(rest.at(-1));
    return { ...g, battles: [] };
  },
}));

const gd = {
  counties: Array.from({ length: 5 }, () => ({
    name: 'C',
    neighbours: [1, 2],
  })),
  buildings: [],
};
const game = (extra: Partial<GameState> = {}) =>
  ({
    version: 1,
    week: 2,
    year: 1462,
    armament: 1,
    architecture: 1,
    counties: Array.from({ length: 5 }, () => ({ owner: 'player' })),
    battles: [
      { county: 3, from: 2, attacker: 'sultan', attackers: {}, defenders: {} },
    ],
    orders: [],
    log: [],
    ...extra,
  }) as unknown as GameState;

describe('BattleScreen help', () => {
  let host: HTMLElement;
  let root: Root;
  const go = vi.fn();
  const render = async (active = true) => {
    await act(async () =>
      root.render(
        <BattleScreen
          art={{} as never}
          gd={gd as never}
          go={go}
          game={game()}
          settings={[0, 0, 0, 0, 0, 1, 1]}
          active={active}
          onGame={vi.fn()}
        />
      )
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  };
  const press = (k: string, init: KeyboardEventInit = {}) =>
    act(async () => {
      dispatchEvent(
        new KeyboardEvent('keydown', { key: k, cancelable: true, ...init })
      );
    });
  const help = () => host.querySelector('[data-testid="help"]');
  beforeEach(async () => {
    started.length = 0;
    go.mockClear();
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await render();
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it.each([
    ['F1', {}],
    ['h', {}],
    ['H', { ctrlKey: true }],
  ])('opens on %s %o and holds the battle', async (k, init) => {
    expect(help()).toBeNull();
    const before = started[0].paused.length;
    await press(k, init);
    expect(help()).toBeTruthy();
    expect(started[0].paused.slice(before)).toEqual([true]);
  });

  it('goes on with the battle once it is closed', async () => {
    await press('F1');
    await act(async () =>
      help()!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    );
    expect(help()).toBeNull();
    expect(started[0].paused.at(-1)).toBe(false);
  });

  it('opens on a click on the panel’s status box', async () => {
    await act(async () => started[0].setup.onHelp?.());
    expect(help()).toBeTruthy();
  });

  it('does not open while the PAUSE key holds the battle, nor from a held key', async () => {
    started[0].keyPaused = true;
    await press('F1');
    expect(help()).toBeNull();
    started[0].keyPaused = false;
    await press('h', { repeat: true });
    expect(help()).toBeNull();
  });

  it('keeps Esc from the main menu while it is open', async () => {
    await press('F1');
    await press('Escape');
    expect(go).not.toHaveBeenCalled();
  });

  it('does not open behind the main menu', async () => {
    await render(false);
    await press('F1');
    expect(help()).toBeNull();
  });
});

describe('BattleScreen Esc', () => {
  let host: HTMLElement;
  let root: Root;
  const go = vi.fn();
  const onGame = vi.fn();
  const render = async (g: GameState, active = true, autosave = true) => {
    await act(async () =>
      root.render(
        <BattleScreen
          art={{} as never}
          gd={gd as never}
          go={go}
          game={g}
          settings={[0, 0, 0, 0, 0, 1, 1]}
          active={active}
          autosave={autosave}
          onGame={onGame}
        />
      )
    );
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  };
  const esc = () =>
    act(async () => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
  beforeEach(() => {
    started.length = 0;
    go.mockClear();
    onGame.mockClear();
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('stores the battle as it stands in the game and opens the main menu', async () => {
    const g = game();
    await render(g);
    await esc();
    expect(onGame).toHaveBeenCalledWith({ ...g, battleSnapshot: snapshot });
    expect(go).toHaveBeenCalledWith('menu');
  });

  it('has a Menu button that does the same, once a finger was used', async () => {
    const button = () =>
      host.querySelector<HTMLElement>('[data-testid="touch-menu"]');
    const g = game();
    await render(g);
    const press = (pointerType: string) =>
      act(async () => {
        dispatchEvent(new PointerEvent('pointerdown', { pointerType }));
      });
    await press('mouse');
    expect(button()).toBeNull();
    await press('touch');
    // Like Esc, it does nothing while the PAUSE key holds the battle.
    started[0].keyPaused = true;
    await act(async () => button()!.click());
    expect(go).not.toHaveBeenCalled();
    started[0].keyPaused = false;
    await act(async () => button()!.click());
    expect(onGame).toHaveBeenCalledWith({ ...g, battleSnapshot: snapshot });
    expect(go).toHaveBeenCalledWith('menu');
    // Not over the leave question, nor behind the main menu.
    await act(async () => started[0].askRetreat());
    expect(button()).toBeNull();
    await render(g, false);
    expect(button()).toBeNull();
  });

  it('opens the main menu in the opening battle too, where there is nowhere to retreat to', async () => {
    // FUN_0044ba30 checks Esc whatever the battle: it never loses it.
    const counties = [0, 1, 2, 3, 4].map((i) => ({
      owner: i === 1 || i === 2 ? 'sultan' : 'player',
    }));
    const g = game({ counties: counties as never });
    await render(g);
    expect(started[0].setup.canLeave).toBe(false);
    await esc();
    expect(onGame).toHaveBeenCalledExactlyOnceWith({
      ...g,
      battleSnapshot: snapshot,
    });
    expect(go).toHaveBeenCalledExactlyOnceWith('menu');
    expect(started[0].retreats).toBe(0);
    expect(started[0].destroyed).toBe(false);
  });

  it('ignores Esc while the PAUSE key holds the battle', async () => {
    await render(game());
    started[0].keyPaused = true;
    await esc();
    expect(go).not.toHaveBeenCalled();
    expect(onGame).not.toHaveBeenCalled();
    started[0].keyPaused = false;
    await esc();
    expect(go).toHaveBeenCalledExactlyOnceWith('menu');
  });

  it('resumes a stored battle of this county when it opens again', async () => {
    await render(game({ battleSnapshot: snapshot }));
    expect(started[0].setup.resume).toBe(snapshot);
  });

  it('starts a stored battle with a side gone afresh, instead of ending it at once', async () => {
    await render(game({ battleSnapshot: { ...snapshot, units: [] } }));
    expect(started[0].setup.resume).toBeUndefined();
  });

  it('can only be left where a neighbouring county is ours', async () => {
    await render(game());
    expect(started[0].setup.canLeave).toBe(true);
    act(() => root.unmount());
    root = createRoot(host);
    const counties = [0, 1, 2, 3, 4].map((i) => ({
      owner: i === 1 || i === 2 ? 'sultan' : 'player',
    }));
    await render(game({ counties: counties as never }));
    expect(started[1].setup.canLeave).toBe(false);
  });

  it('pauses and hides the battle while it is not active, then goes on with the same one', async () => {
    const g = game();
    await render(g);
    await render({ ...g, battleSnapshot: snapshot }, false);
    const screen = host.firstElementChild as HTMLElement;
    expect(screen.style.visibility).toBe('hidden');
    await render({ ...g, battleSnapshot: snapshot });
    expect(screen.style.visibility).toBe('visible');
    expect(started).toHaveLength(1);
    expect(started[0].paused).toEqual([true, false]);
    expect(started[0].destroyed).toBe(false);
  });

  it('ignores Esc and leaves the autosave alone while it is not active', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const g = game();
      await render(g);
      await render(g, false);
      await esc();
      vi.advanceTimersByTime(60_000);
      expect(go).not.toHaveBeenCalled();
      expect(localStorage.length).toBe(0);
      await render(g);
      vi.advanceTimersByTime(15_000);
      expect(localStorage.length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('autosaves on the timer in a real campaign and not in a test scenario', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      await render(game(), true, false);
      vi.advanceTimersByTime(60_000);
      expect(localStorage.length).toBe(0);
      act(() => root.unmount());
      root = createRoot(host);
      await render(game());
      vi.advanceTimersByTime(15_000);
      expect(localStorage.length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goes on to the council by itself when the battle ends', async () => {
    const g = game();
    await render(g);
    await act(async () => started[0].done(won));
    expect(onGame).toHaveBeenCalledExactlyOnceWith({
      ...g,
      battles: [],
      battleSnapshot: undefined,
    });
    expect(go).toHaveBeenCalledExactlyOnceWith('council');
    expect(host.querySelector('button')).toBeNull();
  });

  it('visits a county of ours with its troops on their places and no enemy, and keeps where they stand', async () => {
    const kept = [{ kind: 0, x: 40, y: 50 }];
    const counties = [0, 1, 2, 3, 4].map(() => ({
      owner: 'player',
      army: { 0: 2, 8: 1 },
      positions: kept,
    }));
    const g = game({ battles: [], visit: 3, counties: counties as never });
    await render(g);
    expect(started[0].setup).toMatchObject({
      visit: true,
      player: { 0: 2 },
      enemy: {},
      positions: kept,
    });
    const left = [{ kind: 0 as const, x: 41, y: 52 }];
    await act(async () =>
      started[0].done({ ...won, survivors: [{ 0: 2 }, {}], positions: left })
    );
    const after = onGame.mock.calls[0][0] as GameState;
    expect(after.visit).toBeUndefined();
    expect(after.battles).toEqual([]);
    expect(after.counties[3]).toMatchObject({
      army: { 0: 2, 8: 1 },
      positions: left,
    });
    expect(go).toHaveBeenCalledExactlyOnceWith('council');
  });

  it('resumes only a visit’s snapshot in a visit', async () => {
    const counties = [0, 1, 2, 3, 4].map(() => ({ owner: 'player', army: {} }));
    const visitSnapshot = { ...snapshot, visit: true } as BattleSnapshot;
    await render(
      game({
        battles: [],
        visit: 3,
        counties: counties as never,
        battleSnapshot: visitSnapshot,
      })
    );
    expect(started[0].setup.resume).toBe(visitSnapshot);
    act(() => root.unmount());
    root = createRoot(host);
    await render(
      game({
        battles: [],
        visit: 3,
        counties: counties as never,
        battleSnapshot: snapshot,
      })
    );
    expect(started[1].setup.resume).toBeUndefined();
  });

  it("starts with the county's kept fog and hands the fog it leaves to the campaign", async () => {
    const counties = [0, 1, 2, 3, 4].map((i) => ({
      owner: i === 3 ? 'sultan' : 'player',
      fog: i === 3 ? '1cn4' : undefined,
    }));
    await render(game({ counties: counties as never }));
    expect(started[0].setup.fog).toBe('1cn4');
    aftermaths.length = 0;
    await act(async () => started[0].done({ ...won, fog: '2a,1ck' }));
    expect(aftermaths).toEqual([expect.objectContaining({ fog: '2a,1ck' })]);
  });

  it('starts our defence where the last battle left our troops, and hands their places to the campaign', async () => {
    const kept = [{ kind: 0, x: 40, y: 50 }];
    const counties = [0, 1, 2, 3, 4].map(() => ({
      owner: 'player',
      positions: kept,
    }));
    await render(game({ counties: counties as never }));
    expect(started[0].setup.positions).toBe(kept);
    aftermaths.length = 0;
    const left = [{ kind: 0 as const, x: 41, y: 52 }];
    await act(async () => started[0].done({ ...won, positions: left }));
    expect(aftermaths).toEqual([expect.objectContaining({ positions: left })]);
  });

  it('attacks with no kept places', async () => {
    const counties = [0, 1, 2, 3, 4].map((i) => ({
      owner: i === 3 ? 'sultan' : 'player',
      positions: [{ kind: 0, x: 40, y: 50 }],
    }));
    const battles = [
      { county: 3, from: 2, attacker: 'player', attackers: {}, defenders: {} },
    ];
    await render(
      game({ counties: counties as never, battles: battles as never })
    );
    expect(started[0].setup.positions).toBeUndefined();
  });

  it("gives the county's records to its defenders, and hands the survivors' to the campaign by side", async () => {
    const kept = { 0: [{ hp: 0.5 }] };
    const counties = [0, 1, 2, 3, 4].map(() => ({
      owner: 'player',
      conditions: kept,
    }));
    await render(game({ counties: counties as never }));
    // the Sultan attacks: we are the defenders and his army arrives fresh
    expect(started[0].setup.conditions).toEqual([kept, undefined]);
    aftermaths.length = 0;
    const ours = { 0: [{ blows: 20 }] };
    const his = { 1: [{ hp: 0.25 }] };
    await act(async () => started[0].done({ ...won, conditions: [ours, his] }));
    expect(aftermaths).toEqual([
      expect.objectContaining({
        conditions: { attacker: his, defender: ours },
      }),
    ]);
  });

  it('attacks with fresh troops against the records of the county', async () => {
    const kept = { 1: [{ blows: 30 }] };
    const counties = [0, 1, 2, 3, 4].map((i) => ({
      owner: i === 3 ? 'sultan' : 'player',
      conditions: i === 3 ? kept : { 0: [{ hp: 0.1 }] },
    }));
    const battles = [
      { county: 3, from: 2, attacker: 'player', attackers: {}, defenders: {} },
    ];
    await render(
      game({ counties: counties as never, battles: battles as never })
    );
    expect(started[0].setup.conditions).toEqual([undefined, kept]);
  });

  it('keeps a level a cheat raised behind the menu in the game the menu saves', async () => {
    const g = game({ battleSnapshot: snapshot });
    await render(g);
    await render(g, false);
    act(() => started[0].setup.onRaise?.('armament'));
    expect(onGame).toHaveBeenLastCalledWith({ ...g, armament: 2 });
    expect(started[0].paused).toEqual([true]);
  });

  it('keeps an end that came in behind the menu until it is active again', async () => {
    const g = game();
    await render(g);
    await render(g, false);
    await act(async () => started[0].done(won));
    expect(go).not.toHaveBeenCalled();
    await render(g);
    expect(go).toHaveBeenCalledExactlyOnceWith('council');
  });
});

describe.each(['campaign', 'test scenario'])(
  'the Leave order in a %s battle',
  (kind) => {
    let host: HTMLElement;
    let root: Root;
    const go = vi.fn();
    const onMenu = vi.fn();
    const dialog = () => host.querySelector('[data-testid="leave-dialog"]');
    const key = (type: string, name: string, repeat = false) =>
      act(async () => {
        dispatchEvent(new KeyboardEvent(type, { key: name, repeat }));
      });
    const press = async (name: string) => {
      await key('keydown', name);
      await key('keyup', name);
    };
    beforeEach(async () => {
      started.length = 0;
      go.mockClear();
      host = document.createElement('div');
      document.body.append(host);
      root = createRoot(host);
      const settings = [0, 0, 0, 0, 0, 1, 1];
      await act(async () =>
        root.render(
          kind === 'campaign' ? (
            <BattleScreen
              art={{} as never}
              gd={gd as never}
              go={go}
              game={game()}
              settings={settings}
              active
              onGame={vi.fn()}
            />
          ) : (
            <TestBattleScreen
              art={{} as never}
              gd={gd as never}
              scenario={{ player: {}, enemy: {} } as never}
              settings={settings}
              active
              onMenu={onMenu}
              onDone={vi.fn()}
            />
          )
        )
      );
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      started[0].paused.length = 0;
      await act(async () => started[0].askRetreat());
    });
    afterEach(() => {
      act(() => root.unmount());
      host.remove();
    });

    it('asks first, with the battle paused', () => {
      expect(dialog()).toBeTruthy();
      expect(started[0].paused).toEqual([true]);
      expect(started[0].retreats).toBe(0);
    });

    it.each(['n', 'Escape'])('goes on with the battle on %s', async (k) => {
      await press(k);
      expect(dialog()).toBeNull();
      expect(started[0].paused).toEqual([true, false]);
      expect(started[0].retreats).toBe(0);
      expect(go).not.toHaveBeenCalled();
    });

    it.each(['y', 'j'])('gives up the battle on %s', async (k) => {
      await press(k);
      expect(dialog()).toBeNull();
      expect(started[0].retreats).toBe(1);
    });

    it('answers to a click', async () => {
      await act(async () =>
        host.querySelector<HTMLElement>('[data-testid="leave-no"]')!.click()
      );
      expect(dialog()).toBeNull();
      await act(async () => started[0].askRetreat());
      await act(async () =>
        host.querySelector<HTMLElement>('[data-testid="leave-yes"]')!.click()
      );
      expect(started[0].retreats).toBe(1);
    });

    it('leaves Esc to the question while it is open', async () => {
      await press('Escape');
      expect(dialog()).toBeNull();
      expect(go).not.toHaveBeenCalled();
      expect(onMenu).not.toHaveBeenCalled();
    });

    it('waits until the key is let go, and ignores one held from before', async () => {
      await key('keydown', 'y', true);
      await key('keyup', 'y');
      expect(dialog()).toBeTruthy();
      await key('keydown', 'n');
      expect(dialog()).toBeTruthy();
      await key('keyup', 'n');
      expect(dialog()).toBeNull();
    });
  }
);

describe('a test battle', () => {
  it('opens the main menu on Esc and waits paused behind it', async () => {
    started.length = 0;
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const onMenu = vi.fn();
    const onDone = vi.fn();
    const scenario = { player: {}, enemy: {} } as never;
    const render = (active: boolean) =>
      act(async () =>
        root.render(
          <TestBattleScreen
            art={{} as never}
            gd={gd as never}
            scenario={scenario}
            settings={[0, 0, 0, 0, 0, 1, 1]}
            active={active}
            onMenu={onMenu}
            onDone={onDone}
          />
        )
      );
    await render(true);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    // Not while the PAUSE key holds it.
    started[0].keyPaused = true;
    await act(async () => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onMenu).not.toHaveBeenCalled();
    started[0].keyPaused = false;
    await act(async () => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(onMenu).toHaveBeenCalledTimes(1);
    await render(false);
    expect((host.firstElementChild as HTMLElement).style.visibility).toBe(
      'hidden'
    );
    await act(async () => started[0].done(won));
    expect(onDone).not.toHaveBeenCalled();
    await render(true);
    expect(onDone).toHaveBeenCalledExactlyOnceWith(true);
    expect(started).toHaveLength(1);
    expect(started[0].paused).toEqual([true, false]);
    act(() => root.unmount());
    host.remove();
  });
});
