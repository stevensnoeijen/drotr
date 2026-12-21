import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';
import type { Art } from '../data/assets';
import { newGame } from '../campaign/state';
import { Constructions } from './constructions';

vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('../ui/art-button', () => ({ ArtButton: () => null }));
vi.mock('../ui/text', () => ({
  CELL: { normal: 15, small: 13 },
  INK: '#000',
  textStyle: () => ({}),
  Txt: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  wrapLines: (line: string) => [line],
}));
vi.mock('../audio/sounds', () => ({
  audio: { play: () => undefined },
  SFX: {},
  CANCEL_VOICE: {},
  TRAIN_VOICE: {},
}));

describe.runIf(hasCdGameData())('Constructions mode keys', () => {
  let host: HTMLElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const show = async (keys = true) => {
    const gd = cdGameData()!;
    const game = newGame(gd);
    const sel = 0;
    game.counties[sel].owner = 'player';
    await act(async () =>
      root.render(
        <Constructions
          art={{} as Art}
          gd={gd}
          game={game}
          sel={sel}
          onGame={() => undefined}
          minimapSrc={{ x: 0, y: 0, w: 1, h: 1 }}
          tip={() => ({
            onMouseEnter: () => undefined,
            onMouseLeave: () => undefined,
          })}
          keys={keys}
        />
      )
    );
  };
  const press = (key: string, init: KeyboardEventInit = {}) =>
    act(() => {
      dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));
    });
  const has = (m: string) =>
    host.querySelector(`[data-testid="construction-mode-${m}"]`) !== null;

  it('R, U and B switch the mode; the current one has no button', async () => {
    await show();
    expect(has('build')).toBe(false);
    await press('r');
    expect(has('repair')).toBe(false);
    expect(has('build')).toBe(true);
    await press('U');
    expect(has('upgrade')).toBe(false);
    await press('b');
    expect(has('build')).toBe(false);
  });

  it('ignores keys with a modifier or while the council is paused', async () => {
    await show();
    await press('r', { ctrlKey: true });
    expect(has('build')).toBe(false);
    await show(false);
    await press('r');
    expect(has('build')).toBe(false);
  });
});
