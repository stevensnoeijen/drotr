import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { readSave, writeSave } from '../campaign/save';
import type { GameState } from '../campaign/state';
import { BLOCKED_TIP, LoadSave, slotLabel } from './load-save';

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
vi.mock('../audio/sounds', () => ({
  audio: { play: () => undefined },
  SFX: {},
}));
vi.mock('../data/menu-layout', async () => {
  const { ENGLISH_MENU_LAYOUT } = await import('~/test/menu-layout-fixture');
  return { menuLayout: () => ENGLISH_MENU_LAYOUT };
});

const game = (week: number) =>
  ({ version: 1, week, year: 1462 }) as unknown as GameState;

describe('save slot labels', () => {
  it('call slot 0 the autosave', () => {
    const s = {
      slot: '0',
      name: 'Week 3, 1462',
      savedAt: new Date(2026, 11, 12, 14, 5).toISOString(),
      state: game(3),
    };
    expect(slotLabel(s, 0)).toBe('Autosave 12 Dec 14:05: Week 3, 1462');
    expect(slotLabel({ ...s, slot: '1' }, 1)).toBe('Week 3, 1462');
    expect(slotLabel(null, 0)).toBe('Kept for the autosave');
    expect(slotLabel(null, 0, false)).toBe('');
    expect(slotLabel({ ...s, manual: true }, 0)).toBe('Week 3, 1462');
  });
});

describe('the Load and Save panels', () => {
  let host: HTMLElement;
  let root: Root;
  const byId = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const go = vi.fn();
  const render = (mode: 'load' | 'save', onLoad = vi.fn()) =>
    act(async () =>
      root.render(
        <LoadSave
          art={{} as Art}
          gd={{} as GameData}
          go={go}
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

  const press = (key: string, init: KeyboardEventInit = {}) =>
    act(async () => {
      dispatchEvent(
        new KeyboardEvent('keydown', { key, cancelable: true, ...init })
      );
    });
  const selected = () =>
    [...host.querySelectorAll('[data-testid^="slot-"]')].findIndex(
      (el) => (el as HTMLElement).style.outline !== ''
    );

  beforeEach(() => {
    localStorage.clear();
    go.mockClear();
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

  it('say on hover that slot 0 is kept for the autosave, on Save only', async () => {
    const hover = (id: string, type: string) =>
      act(async () => {
        byId(id).dispatchEvent(new MouseEvent(type, { bubbles: true }));
      });
    await render('save');
    await hover('slot-0', 'mouseover');
    expect(byId('blocked-tip').textContent).toBe(BLOCKED_TIP);
    await hover('slot-0', 'mouseout');
    expect(byId('blocked-tip')).toBeNull();
    await hover('slot-1', 'mouseover');
    expect(byId('blocked-tip')).toBeNull();
    await render('load');
    await hover('slot-0', 'mouseover');
    expect(byId('blocked-tip')).toBeNull();
  });

  describe('the keys (button hotkeys of FUN_0045db60: Enter is OK, Esc is Cancel)', () => {
    it('loads the selected slot on Enter, from anywhere on the panel', async () => {
      const onLoad = vi.fn();
      await render('load', onLoad);
      await press('Enter');
      expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ week: 5 }));
    });

    it('closes on Esc, and not on a Ctrl chord or a held key', async () => {
      await render('load');
      await press('Escape', { ctrlKey: true });
      await press('Escape', { repeat: true });
      expect(go).not.toHaveBeenCalled();
      await press('Escape');
      expect(go).toHaveBeenCalledExactlyOnceWith('menu');
    });

    it('steps the slot with the arrows and Tab, and picks with Home, End and 1..8, on Load', async () => {
      const onLoad = vi.fn();
      await render('load', onLoad);
      expect(selected()).toBe(0);
      await press('ArrowDown');
      expect(selected()).toBe(1);
      await press('Tab');
      expect(selected()).toBe(2);
      await press('Tab', { shiftKey: true });
      await press('ArrowUp');
      expect(selected()).toBe(0);
      await press('ArrowUp');
      expect(selected()).toBe(0);
      await press('End');
      expect(selected()).toBe(7);
      await press('ArrowDown');
      expect(selected()).toBe(7);
      await press('2');
      expect(selected()).toBe(1);
      await press('Home');
      expect(selected()).toBe(0);
      await press('2');
      await press('Enter');
      expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ week: 2 }));
    });

    it('saves under the name in the field on Enter', async () => {
      await render('save');
      // The first free slot is selected: 2.
      await press('Enter');
      expect(readSave('2')?.state.week).toBe(7);
      expect(go).toHaveBeenCalledWith('menu');
    });

    it('steps over the autosave slot on Save, and takes that slot’s name', async () => {
      await render('save');
      expect(selected()).toBe(2);
      await press('ArrowUp');
      expect(selected()).toBe(1);
      expect(
        (byId('slot-1').querySelector('input') as HTMLInputElement).value
      ).toBe('Mine');
      await press('ArrowUp');
      expect(selected()).toBe(1);
      await press('ArrowDown');
      expect(selected()).toBe(2);
    });

    it('leaves the digits and Home and End to the name field on Save', async () => {
      await render('save');
      await press('3');
      await press('End');
      expect(selected()).toBe(2);
    });

    it('closes on Esc from the name field', async () => {
      await render('save');
      byId('slot-2')
        .querySelector('input')!
        .dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
        );
      expect(go).toHaveBeenCalledWith('menu');
    });
  });
});
