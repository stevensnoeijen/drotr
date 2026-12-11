import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BattleResult } from '../battle/battle';
import type { BattleSnapshot, GameState } from '../campaign/state';
import { BattleScreen } from './battle-screen';

// Esc in a battle stores it as it stands and goes to the main menu. The Pixi
// battle itself is stubbed.
const snapshot = {
  county: 3,
  units: [],
  corpses: [],
} as unknown as BattleSnapshot;
const started: {
  setup: { resume?: BattleSnapshot };
  done: (r: BattleResult) => void;
  paused: boolean[];
  destroyed: boolean;
}[] = [];
vi.mock('../battle/battle', () => ({
  startBattle: (
    _el: unknown,
    _art: unknown,
    _gd: unknown,
    setup: { resume?: BattleSnapshot },
    done: (r: BattleResult) => void
  ) => {
    const b = { setup, done, paused: [] as boolean[], destroyed: false };
    started.push(b);
    return Promise.resolve({
      snapshot: () => snapshot,
      setSettings: () => undefined,
      setPaused: (p: boolean) => b.paused.push(p),
      destroy: () => {
        b.destroyed = true;
      },
    });
  },
}));
vi.mock('./battle-outcome', () => ({
  BattleOutcome: () => <div data-testid="outcome" />,
}));

const gd = {
  counties: Array.from({ length: 5 }, () => ({ name: 'C' })),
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

describe('BattleScreen Esc', () => {
  let host: HTMLElement;
  let root: Root;
  const go = vi.fn();
  const onGame = vi.fn();
  const render = async (g: GameState, active = true) => {
    await act(async () =>
      root.render(
        <BattleScreen
          art={{} as never}
          gd={gd as never}
          go={go}
          game={g}
          settings={[0, 0, 0, 0, 0, 1, 1]}
          active={active}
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

  it('resumes a stored battle of this county when it opens again', async () => {
    await render(game({ battleSnapshot: snapshot }));
    expect(started[0].setup.resume).toBe(snapshot);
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

  it('shows a result that came in behind the menu once it is active again', async () => {
    const g = game();
    await render(g);
    await render(g, false);
    await act(async () =>
      started[0].done({ winner: 0 } as unknown as BattleResult)
    );
    expect(host.querySelector('[data-testid="outcome"]')).toBeNull();
    await render(g);
    expect(host.querySelector('[data-testid="outcome"]')).toBeTruthy();
  });

  it('does nothing while the battle result is shown', async () => {
    await render(game());
    await act(async () =>
      started[0].done({
        winner: 0,
        survivors: [{}, {}],
        veterans: [{}, {}],
        health: [1, 1],
        damage: {},
      } as unknown as BattleResult)
    );
    await esc();
    expect(onGame).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  });
});
