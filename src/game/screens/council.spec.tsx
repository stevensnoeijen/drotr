import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';
import type { Art } from '../data/assets';
import { setLanguage } from '../i18n';
import { countyIncome, newGame, type GameState } from '../campaign/state';
import { Council } from './council';

// The council's text in the chosen language. Art and canvas text are stubbed:
// a Txt renders its text as a plain span.
vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('../ui/art-button', () => ({ ArtButton: () => null }));
vi.mock('../ui/cursor', () => ({ cursorCss: () => '' }));
vi.mock('../ui/text', () => ({
  CELL: { normal: 15, small: 13 },
  INK: '#000',
  textStyle: () => ({}),
  Txt: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('../audio/sounds', () => ({
  audio: { play: () => undefined },
  SFX: {},
  TRAIN_VOICE: {},
}));

describe.runIf(hasCdGameData())('council text', () => {
  let host: HTMLElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    act(() => root.unmount());
    host.remove();
    await setLanguage('en');
  });

  const render = async ({
    game = newGame(cdGameData()!),
    onGame = () => undefined,
    paused = true,
  }: {
    game?: GameState;
    onGame?: (g: GameState) => void;
    paused?: boolean;
  } = {}) => {
    const gd = cdGameData()!;
    await act(async () =>
      root.render(
        <Council
          art={{} as Art}
          gd={gd}
          go={() => undefined}
          game={game}
          onGame={onGame}
          paused={paused}
        />
      )
    );
  };
  /** Moves the mouse onto an element, as React's onMouseEnter listens for it. */
  const hover = (el: Element) =>
    act(() => {
      el.dispatchEvent(
        new MouseEvent('mouseover', {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
    });

  it('shows the tab help in English', async () => {
    await render();
    await hover(host.querySelector('[data-testid="tab-training"]')!);
    expect(host.textContent).toContain('Selects training');
  });

  it('shows the tab help in Dutch', async () => {
    await setLanguage('nl');
    await render();
    await hover(host.querySelector('[data-testid="tab-movements"]')!);
    expect(host.textContent).toContain('Selecteer bewegingen');
  });

  describe('Information tab', () => {
    const open = () =>
      act(() =>
        (
          host.querySelector('[data-testid="tab-information"]') as HTMLElement
        ).click()
      );
    /** A game in which every county is the Sultan's, so the council opens on Fagaras as an enemy county. */
    const enemyFagaras = (intel?: GameState['counties'][number]['intel']) => {
      const g = newGame(cdGameData()!);
      return {
        ...g,
        counties: g.counties.map((c) => ({
          ...c,
          owner: 'sultan' as const,
          intel,
        })),
      };
    };

    it('tells about our own county: yields, troops and help', async () => {
      const gd = cdGameData()!;
      const g = newGame(gd);
      const own = gd.counties.findIndex((c) => c.map === 'fagaras');
      const game = {
        ...g,
        counties: g.counties.map((c, i) =>
          i === own
            ? {
                ...c,
                owner: 'player' as const,
                army: { 0: 6, 1: 15, 3: 2, 5: 1, 6: 1 },
              }
            : c
        ),
      };
      await render({ game });
      await open();
      expect(host.textContent).toContain('About Fagaras');
      expect(host.textContent).not.toContain('In Fagaras');
      const inc = countyIncome(gd, game, own);
      const spans = [...host.querySelectorAll('span')].map(
        (s) => s.textContent
      );
      for (const n of [inc.gold, inc.material, inc.food, inc.men])
        expect(spans).toContain(String(n));
      for (const n of [6, 15, 2]) expect(spans).toContain(String(n));
      await hover(host.querySelector('[data-testid="info-gold"]')!);
      expect(host.textContent).toContain('Gold resources produced per week');
      await hover(host.querySelector('[data-testid="info-troops"]')!);
      expect(host.textContent).toContain('Shows all your troops in province');
    });

    it('asks for a spy first in an enemy county we know nothing of', async () => {
      await render({ game: enemyFagaras() });
      await open();
      expect(host.textContent).toContain('Send a spy first');
      expect(host.textContent).not.toContain('This is not known, yet...');
      await hover(host.querySelector('[data-testid="info-troops"]')!);
      expect(host.textContent).toContain('Shows all his troops in province');
    });

    it('shows what our spies have reported so far', async () => {
      await render({ game: enemyFagaras({ resources: true }) });
      await open();
      expect(host.textContent).toContain('Our spies report');
      expect(host.textContent?.split('This is not known, yet...').length).toBe(
        3
      );
      await render({ game: enemyFagaras({ resources: true, army: true }) });
      expect(host.textContent?.split('This is not known, yet...').length).toBe(
        2
      );
      await render({
        game: enemyFagaras({ resources: true, army: true, buildings: true }),
      });
      expect(host.textContent).not.toContain('This is not known, yet...');
    });
  });

  it('ends a quiet week without a message in the Accounts scroll', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const game = { ...newGame(cdGameData()!), battles: [], messages: [] };
    let next: GameState | undefined;
    await render({ game, onGame: (g) => (next = g), paused: false });
    expect(host.querySelector('[data-testid="accounts"]')).toBeNull();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    });
    expect(next?.week).toBe(game.week + 1);
    expect(next?.messages).toEqual([]);
  });

  it('lays out the Accounts scroll as the original: picture, text column at 0x13b, a line every 15 pixels', async () => {
    const game = {
      ...newGame(cdGameData()!),
      battles: [],
      messages: [{ title: 'Accounts', lines: ['First line', 'Second line'] }],
    };
    await render({ game });
    const scroll = host.querySelector<HTMLElement>('[data-testid="accounts"]')!;
    expect(scroll.style.left).toBe('160px');
    expect(scroll.style.top).toBe('120px');
    const texts = [...scroll.querySelectorAll<HTMLElement>('[data-text]')];
    expect(texts.map((t) => t.dataset.text)).toEqual([
      'Accounts',
      'First line',
      'Second line',
    ]);
    // popup-relative: absolute 0x13b / 0xaa, then 0xb9, 0xc8
    expect(texts.map((t) => [t.style.left, t.style.top])).toEqual([
      [`${0x13b - 0xa0}px`, `${0xaa - 0x78}px`],
      [`${0x13b - 0xa0}px`, `${0xb9 - 0x78}px`],
      [`${0x13b - 0xa0}px`, `${0xc8 - 0x78}px`],
    ]);
    const picture = scroll.querySelectorAll(
      'canvas:not([data-text])'
    )[1] as HTMLElement;
    expect([picture.style.left, picture.style.top]).toEqual([
      `${0xb0 - 0xa0}px`,
      `${0xa5 - 0x78}px`,
    ]);
  });
});
