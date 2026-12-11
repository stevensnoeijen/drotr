import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { cdGameData, hasCdGameData } from '~/test/game-data';
import type { Art } from '../data/assets';
import { setLanguage } from '../i18n';
import { newGame } from '../campaign/state';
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
    act(() => root.unmount());
    host.remove();
    await setLanguage('en');
  });

  const render = async () => {
    const gd = cdGameData()!;
    await act(async () =>
      root.render(
        <Council
          art={{} as Art}
          gd={gd}
          go={() => undefined}
          game={newGame(gd)}
          onGame={() => undefined}
          paused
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
});
