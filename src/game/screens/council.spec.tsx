import { act, useState, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';
import type { Art } from '../data/assets';
import { setLanguage } from '../i18n';
import { countyIncome, newGame, type GameState } from '../campaign/state';
import { Council } from './council';

// The council's text in the chosen language. Art and canvas text are stubbed:
// a Txt renders its text as a plain span and an ArtImage as an empty canvas, both
// keeping their position so layout can be checked.
vi.mock('../ui/art-image', () => ({
  ArtImage: ({ x, y }: { x?: number; y?: number }) => (
    <canvas style={{ left: x, top: y }} />
  ),
}));
vi.mock('../ui/art-button', () => ({ ArtButton: () => null }));
vi.mock('../ui/cursor', () => ({ cursorCss: () => '' }));
vi.mock('../ui/text', () => ({
  CELL: { normal: 15, small: 13 },
  INK: '#000',
  textStyle: () => ({}),
  Txt: ({
    children,
    x,
    y,
  }: {
    children: ReactNode;
    x?: number;
    y?: number;
  }) => (
    <span
      data-text={typeof children === 'string' ? children : undefined}
      style={{ left: x, top: y }}
    >
      {children}
    </span>
  ),
  wrapLines: (line: string) => [line],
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
    art = {} as Art,
  }: {
    game?: GameState;
    onGame?: (g: GameState) => void;
    paused?: boolean;
    art?: Art;
  } = {}) => {
    const gd = cdGameData()!;
    await act(async () =>
      root.render(
        <Council
          art={art}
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

  it('opens on the county kept from before a battle or visit, and reports a new selection', async () => {
    const picked: number[] = [];
    const g = newGame(cdGameData()!);
    await act(async () =>
      root.render(
        <Council
          art={{} as Art}
          gd={cdGameData()!}
          go={() => undefined}
          game={g}
          onGame={() => undefined}
          selected={7}
          onSelect={(i) => picked.push(i)}
        />
      )
    );
    await act(async () =>
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }))
    );
    expect(picked).toEqual([8]);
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

  describe('help screen', () => {
    const art = { crop: () => ({}) } as unknown as Art;
    const help = () => host.querySelector('[data-testid="help"]');
    const press = (key: string, init: KeyboardEventInit = {}) =>
      act(async () => {
        dispatchEvent(
          new KeyboardEvent('keydown', { key, cancelable: true, ...init })
        );
      });
    /** The campaign's opening message is read away first. */
    const read = () => ({ ...newGame(cdGameData()!), messages: [] });
    beforeEach(() => {
      HTMLCanvasElement.prototype.getContext = vi.fn(() => null);
    });

    it.each([['F1'], ['h']])('opens on %s, and closes on Esc', async (key) => {
      await render({ art, paused: false, game: read() });
      expect(help()).toBeNull();
      await press(key);
      expect(help()).toBeTruthy();
      await press('Escape');
      expect(help()).toBeNull();
      // Let the key go, as the help waits for it.
      await act(async () => {
        dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' }));
      });
    });

    it('opens on a click on the quick help box, which says so while hovered', async () => {
      await render({ art, paused: false, game: read() });
      const box = host.querySelector('[data-testid="help-box"]')!;
      await hover(box);
      expect(host.textContent).toContain('Provides you with quickhelp');
      expect(host.textContent).toContain('Click here for helpscreen');
      await act(async () => (box as HTMLElement).click());
      expect(help()).toBeTruthy();
    });

    it('does not open over a message, nor while the council waits behind another screen', async () => {
      // A new game opens with a message.
      await render({ art, paused: false });
      await press('F1');
      expect(help()).toBeNull();
      expect(host.querySelector('[data-testid="help-box"]')).toBeNull();
      await render({ art, paused: true, game: read() });
      await press('F1');
      expect(help()).toBeNull();
    });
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
      // 6 swordsmen are 2 groups, 15 crossbowmen 3, 2 juggernauts 2 (FUN_00437d89 counts army records)
      for (const n of [2, 3, 2]) expect(spans).toContain(String(n));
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

  describe('Movements tab', () => {
    const FAGARAS = 3;
    /** Fagaras ours with `army`, every other county the Sultan's; no message or battle waiting. */
    const fagaras = (
      army: GameState['counties'][number]['army'],
      orders: GameState['orders'] = []
    ): GameState => {
      const g = newGame(cdGameData()!);
      return {
        ...g,
        battles: [],
        messages: [],
        orders,
        counties: g.counties.map((c, i) => ({
          ...c,
          owner: i === FAGARAS ? ('player' as const) : ('sultan' as const),
          army: i === FAGARAS ? army : c.army,
        })),
      };
    };
    /** Renders `game` and every state the council hands back, as the app does; returns the latest. */
    const live = async (game: GameState) => {
      const state = { game };
      const show = (art: Art) =>
        act(async () =>
          root.render(
            <Live initial={game} art={art} onState={(g) => (state.game = g)} />
          )
        );
      await show({} as Art);
      act(() =>
        host
          .querySelector<HTMLElement>('[data-testid="tab-movements"]')!
          .click()
      );
      return { state, show };
    };
    const icons = () =>
      [...host.querySelectorAll<HTMLElement>('[data-testid^="troop-"]')].map(
        (e) => `${e.dataset.testid!.slice(6)}${e.dataset.state![0]}`
      );
    const icon = (n: number) =>
      host.querySelectorAll<HTMLElement>('[data-testid^="troop-"]')[n];
    const press = (el: Element) =>
      act(() => {
        el.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, button: 0 })
        );
      });
    const key = (k: string) =>
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: k }));
      });
    const neighbour = () => cdGameData()!.counties[FAGARAS].neighbours[0];

    it('shows one icon per army record, its moving units last', async () => {
      await live(
        fagaras({ 0: 7, 8: 1 }, [
          { from: FAGARAS, to: neighbour(), army: { 1: 5 } },
        ])
      );
      expect(host.textContent).toContain('From Fagaras');
      expect(icons()).toEqual(['0f', '0f', '8f', '1m']);
    });

    it('picks and frees an icon with a click, and each icon once when dragged over', async () => {
      await live(fagaras({ 3: 3 }));
      await press(icon(1));
      expect(icons()).toEqual(['3f', '3s', '3f']);
      await press(icon(1));
      expect(icons()).toEqual(['3f', '3f', '3f']);
      for (const n of [0, 2])
        act(() => {
          icon(n).dispatchEvent(
            new MouseEvent('mouseover', {
              bubbles: true,
              buttons: 1,
              relatedTarget: document.body,
            })
          );
        });
      expect(icons()).toEqual(['3s', '3f', '3s']);
    });

    it('selects and deselects all with Space and the right click in turn, leaving moving units alone', async () => {
      await live(
        fagaras({ 3: 2 }, [{ from: FAGARAS, to: neighbour(), army: { 3: 1 } }])
      );
      await key(' ');
      expect(icons()).toEqual(['3s', '3s', '3m']);
      await key(' ');
      expect(icons()).toEqual(['3f', '3f', '3m']);
      const box = host.querySelector('[data-testid="troops"]')!;
      const right = () =>
        act(() => {
          box.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
          );
        });
      await right();
      expect(icons()).toEqual(['3s', '3s', '3m']);
      await right();
      expect(icons()).toEqual(['3f', '3f', '3m']);
    });

    it('inverts the units picked with Backspace', async () => {
      await live(fagaras({ 3: 3 }));
      await press(icon(0));
      await key('Backspace');
      expect(icons()).toEqual(['3f', '3s', '3s']);
    });

    it('sends the men of the groups picked to a neighbouring county it is clicked on, and stays on its own county', async () => {
      const gd = cdGameData()!;
      const to = neighbour();
      // 7 swordsmen: a group of five and a part group of two; one crossbowman group of five
      const { state, show } = await live(fagaras({ 0: 12, 1: 5 }));
      expect(icons()).toEqual(['0f', '0f', '0f', '1f']);
      await press(icon(2));
      await press(icon(3));
      // the province map finds the county under the mouse by its picture's pixels: only the target's is solid here
      const p = gd.counties[to].piece;
      const map = host.querySelector<HTMLElement>(
        '[data-testid="province-map"]'
      )!;
      vi.spyOn(map, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 400,
      } as DOMRect);
      const art = {
        crop: (_: string, r: { y: number }) => ({
          getContext: () => ({
            getImageData: () => ({ data: [0, 0, 0, r.y === p.y ? 255 : 0] }),
          }),
        }),
      };
      const now = vi.spyOn(performance, 'now').mockReturnValue(10_000);
      await show(art as unknown as Art);
      act(() => {
        map.dispatchEvent(
          new MouseEvent('click', {
            bubbles: true,
            clientX: p.dx + p.w / 2,
            clientY: p.dy + p.h / 2,
          })
        );
      });
      expect(state.game.orders).toEqual([
        { from: FAGARAS, to, army: { 0: 2, 1: 5 } },
      ]);
      expect(state.game.counties[FAGARAS].army).toEqual({ 0: 10 });
      expect(host.textContent).toContain('From Fagaras');

      // A double-click sends them once: its second click, on the new arrow, does not call them back.
      const arrow = () =>
        host.querySelector<HTMLElement>(
          `[data-testid="order-${FAGARAS}-${to}"]`
        )!;
      now.mockReturnValue(10_400);
      act(() => arrow().click());
      expect(state.game.orders).toHaveLength(1);
      now.mockReturnValue(10_600);
      act(() => arrow().click());
      expect(state.game.orders).toEqual([]);
    });

    it('calls a moving group back with a click, all its men at once', async () => {
      const to = neighbour();
      const { state } = await live(
        fagaras({ 0: 5 }, [{ from: FAGARAS, to, army: { 0: 7 } }])
      );
      expect(icons()).toEqual(['0f', '0m', '0m']);
      await press(icon(2));
      expect(state.game.orders).toEqual([
        { from: FAGARAS, to, army: { 0: 5 } },
      ]);
      expect(state.game.counties[FAGARAS].army).toEqual({ 0: 7 });
      expect(icons()).toEqual(['0f', '0f', '0m']);
    });

    it('calls a whole move back with a click on its arrow, and keeps the same units picked', async () => {
      const [to, other] = cdGameData()!.counties[FAGARAS].neighbours;
      const kept = { from: FAGARAS, to: other, army: { 0: 5 } };
      const { state } = await live(
        fagaras({ 0: 5, 3: 1 }, [
          { from: FAGARAS, to, army: { 0: 10, 1: 5 } },
          kept,
        ])
      );
      await press(icon(0));
      await press(icon(1));
      expect(icons()).toEqual(['0s', '3s', '0m', '0m', '1m', '0m']);
      const arrow = host.querySelector<HTMLElement>(
        `[data-testid="order-${FAGARAS}-${to}"]`
      )!;
      await hover(arrow);
      expect(host.textContent).toContain('Click to cancel');
      act(() => arrow.click());
      expect(state.game.orders).toEqual([kept]);
      expect(state.game.counties[FAGARAS].army).toEqual({ 0: 15, 1: 5, 3: 1 });
      expect(icons()).toEqual(['0f', '0f', '0s', '1f', '3s', '0m']);
      expect(host.textContent).not.toContain('Click to cancel');
      expect(host.textContent).toContain('From Fagaras');
    });

    it('takes no click on the arrow of an attack on us', async () => {
      const g = fagaras({ 0: 5 });
      await live({
        ...g,
        battles: [
          {
            ...newGame(cdGameData()!).battles[0],
            attacker: 'sultan',
            from: neighbour(),
            county: FAGARAS,
          },
        ],
      });
      expect(host.querySelector('[data-testid^="order-"]')).toBeNull();
    });

    it("tells to conquer a county of the Sultan's first", async () => {
      const g = fagaras({ 0: 1 });
      await live({
        ...g,
        counties: g.counties.map((c) => ({ ...c, owner: 'sultan' as const })),
      });
      expect(host.textContent).toContain('Conquer this province first');
      expect(icons()).toEqual([]);
      await hover(host.querySelector('[data-testid="troops"]')!);
      expect(host.textContent).toContain('Select troops and click on a');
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
    const picture = scroll.querySelectorAll('canvas')[1] as HTMLElement;
    expect([picture.style.left, picture.style.top]).toEqual([
      `${0xb0 - 0xa0}px`,
      `${0xa5 - 0x78}px`,
    ]);
  });
});

/** The council with its game kept in React state, as the app keeps it; `onState` sees each new game. */
function Live({
  initial,
  art,
  onState,
}: {
  initial: GameState;
  art: Art;
  onState: (g: GameState) => void;
}) {
  const [game, setGame] = useState(initial);
  return (
    <Council
      art={art}
      gd={cdGameData()!}
      go={() => undefined}
      game={game}
      onGame={(g) => {
        onState(g);
        setGame(g);
      }}
      paused={false}
    />
  );
}
