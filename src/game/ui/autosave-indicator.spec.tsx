import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import { savedWhen, writeAutosave, writeSave } from '../campaign/save';
import type { GameState } from '../campaign/state';
import {
  AutosaveIndicator,
  autosaveTip,
  GLASS_SIZE,
  SAND_STEP_MS,
  sandStep,
} from './autosave-indicator';
import { HOURGLASS } from './hourglass';

// The hourglass's art is stubbed: only its steps of sand are checked.
vi.mock('./hourglass', () => ({
  HOURGLASS: { w: 17, h: 31, steps: 7 },
  Hourglass: ({ progress }: { progress: number }) => (
    <i data-testid="hourglass" data-progress={progress} />
  ),
}));

const game = { version: 1, week: 2, year: 1462 } as GameState;
const RUN_MS = (HOURGLASS.steps + 1) * SAND_STEP_MS;

describe('the sand of the autosave hourglass', () => {
  const at = '2026-12-12T14:05:00.000Z';
  const t = Date.parse(at);
  it('runs through its steps right after a save, then stands still', () => {
    expect(sandStep(at, t)).toBe(0);
    expect(sandStep(at, t + SAND_STEP_MS)).toBe(1);
    expect(sandStep(at, t + RUN_MS - 1)).toBe(HOURGLASS.steps);
    expect(sandStep(at, t + RUN_MS)).toBeNull();
    expect(sandStep(at, t + 60_000)).toBeNull();
  });
  it('starts from the top for a save in the future, and stands still for a bad time', () => {
    expect(sandStep(at, t - 5000)).toBe(0);
    expect(sandStep('not a date', t)).toBeNull();
  });
  it('says when the last autosave was on hover', () => {
    expect(autosaveTip(at)).toBe(`Autosaved ${savedWhen(at)}`);
  });
});

describe('the autosave hourglass', () => {
  let host: HTMLElement;
  let root: Root;
  const glass = () =>
    host.querySelector<HTMLElement>('[data-testid="autosave-indicator"]');
  const tip = () => host.querySelector('[data-testid="autosave-tip"]');
  const render = (props: { fixed?: boolean; scale?: number } = {}) =>
    act(async () =>
      root.render(<AutosaveIndicator art={{} as Art} {...props} />)
    );
  const wait = (ms: number) => act(async () => vi.advanceTimersByTime(ms));
  const hover = (enter: boolean) =>
    act(async () => {
      glass()!.dispatchEvent(
        new MouseEvent(enter ? 'mouseover' : 'mouseout', { bubbles: true })
      );
    });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  it('stands still with the last autosave in slot 0, and tells its time on hover', async () => {
    vi.setSystemTime(Date.parse('2026-12-12T10:00:00Z'));
    writeSave('0', 'Week 2, 1462', game);
    vi.setSystemTime(Date.parse('2026-12-12T12:00:00Z'));
    await render();
    // Nothing was autosaved yet in this page: slot 0 tells the time.
    expect(glass()!.getAttribute('aria-label')).toBe(
      autosaveTip('2026-12-12T10:00:00.000Z')
    );
    expect(glass()!.dataset.state).toBe('still');
    expect(tip()).toBeNull();
    await hover(true);
    expect(tip()!.querySelector('canvas')!.getAttribute('aria-label')).toBe(
      glass()!.getAttribute('aria-label')
    );
    await hover(false);
    expect(tip()).toBeNull();
  });

  it('runs its sand through on an autosave, then stands still again', async () => {
    await render();
    let saved = '';
    await act(async () => {
      saved = writeAutosave('Week 2, 1462', game)!.savedAt;
    });
    expect(glass()!.getAttribute('aria-label')).toBe(autosaveTip(saved));
    const seen: string[] = [];
    for (let i = 0; i <= HOURGLASS.steps + 1; i++) {
      seen.push(`${glass()!.dataset.state} ${glass()!.dataset.sand}`);
      await wait(SAND_STEP_MS);
    }
    expect(seen).toEqual([
      ...Array.from({ length: HOURGLASS.steps + 1 }, (_, i) => `running ${i}`),
      'still 0',
    ]);
    expect(
      host
        .querySelector('[data-testid="hourglass"]')!
        .getAttribute('data-progress')
    ).toBe('0');
  });

  it('runs the rest of the way when it appears just after an autosave', async () => {
    writeAutosave('Week 2, 1462', game);
    await wait(3 * SAND_STEP_MS);
    await render();
    expect(glass()!.dataset.sand).toBe('3');
    // One step at a time: each step's timer starts once the last one is drawn.
    for (let i = 3; i <= HOURGLASS.steps; i++) await wait(SAND_STEP_MS);
    expect(glass()!.dataset.state).toBe('still');
  });

  it('takes the mouse only on its own small area', async () => {
    writeAutosave('Week 2, 1462', game);
    await render({ fixed: true, scale: 2 });
    const g = glass()!;
    expect(g.style.position).toBe('fixed');
    expect(g.style.transform).toBe('scale(2)');
    expect([g.style.width, g.style.height]).toEqual([
      `${Math.round(HOURGLASS.w * GLASS_SIZE)}px`,
      `${Math.round(HOURGLASS.h * GLASS_SIZE)}px`,
    ]);
  });
});

describe('the autosave hourglass without any autosave', () => {
  it('is not there', async () => {
    vi.resetModules();
    localStorage.clear();
    const { AutosaveIndicator: Fresh } = await import('./autosave-indicator');
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<Fresh art={{} as Art} />));
    expect(host.innerHTML).toBe('');
    act(() => root.unmount());
  });
});
