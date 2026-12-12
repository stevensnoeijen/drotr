import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { readSave, writeSave } from '../campaign/save';
import type { GameState } from '../campaign/state';
import { LoadSave, savedWhen, slotLabel } from './load-save';

// The slots of the Load and Save panels. Art is stubbed, and a Txt renders its text as a plain span.
vi.mock('../ui/art-image', () => ({ ArtImage: () => null }));
vi.mock('../ui/art-button', () => ({
  ArtButton: ({
    onClick,
    disabled,
  }: {
    onClick: () => void;
    disabled?: boolean;
  }) => (
    <button data-testid="ok" disabled={disabled} onClick={onClick}>
      ok
    </button>
  ),
}));
vi.mock('../ui/text', () => ({
  CELL: { normal: 15, small: 13 },
  textStyle: () => ({}),
  Txt: ({ children }: { children: ReactNode }) => <span>{children}</span>,
}));
vi.mock('../data/menu-layout', async () => {
  const { ENGLISH_MENU_LAYOUT } = await import('~/test/menu-layout-fixture');
  return { menuLayout: () => ENGLISH_MENU_LAYOUT };
});

const game = (week: number) =>
  ({ version: 1, week, year: 1462 }) as unknown as GameState;

describe('save slot labels', () => {
  const now = new Date(2026, 11, 12, 18, 30);
  it('give the time of a save from today, else its date', () => {
    expect(savedWhen(new Date(2026, 11, 12, 9, 5).toISOString(), now)).toBe(
      '09:05'
    );
    expect(savedWhen(new Date(2026, 11, 11, 9, 5).toISOString(), now)).toBe(
      '11 Dec'
    );
    expect(savedWhen('not a date', now)).toBe('');
  });

  it('call slot 0 the autosave', () => {
    const s = {
      slot: '0',
      name: 'Week 3, 1462',
      savedAt: new Date(2026, 11, 12, 14, 5).toISOString(),
      state: game(3),
    };
    expect(slotLabel(s, 0, now)).toBe('Autosave 14:05: Week 3, 1462');
    expect(slotLabel({ ...s, slot: '1' }, 1, now)).toBe('Week 3, 1462');
    expect(slotLabel(null, 0, now)).toBe('');
  });
});

describe('the Load and Save panels', () => {
  let host: HTMLElement;
  let root: Root;
  const byId = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const render = (mode: 'load' | 'save', onLoad = vi.fn()) =>
    act(async () =>
      root.render(
        <LoadSave
          art={{} as Art}
          gd={{} as GameData}
          go={() => undefined}
          mode={mode}
          game={game(7)}
          onLoad={onLoad}
        />
      )
    );
  const dblclick = (id: string) =>
    act(async () => {
      byId(id).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    });

  beforeEach(() => {
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    writeSave('0', 'Week 5, 1462', game(5));
    writeSave('1', 'Mine', game(2));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('load the autosave from slot 0, among 8 rows', async () => {
    const onLoad = vi.fn();
    await render('load', onLoad);
    expect(host.querySelectorAll('[data-testid^="slot-"]')).toHaveLength(8);
    expect(byId('slot-0').textContent).toMatch(/^Autosave .*: Week 5, 1462$/);
    await dblclick('slot-0');
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ week: 5 }));
  });

  it('never write over slot 0 from the Save panel', async () => {
    await render('save');
    // A save goes to the first empty slot by default.
    expect(byId('slot-2').querySelector('input')).toBeTruthy();
    await act(async () => byId('slot-0').click());
    expect(byId('slot-0').querySelector('input')).toBeNull();
    expect(byId('slot-0').getAttribute('aria-disabled')).toBe('true');
    await dblclick('slot-0');
    expect(readSave('0')?.state.week).toBe(5);
    await act(async () => byId('ok').click());
    expect(readSave('0')?.state.week).toBe(5);
    expect(readSave('2')?.state.week).toBe(7);
  });
});
