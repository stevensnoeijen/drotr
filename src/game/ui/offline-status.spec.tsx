import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  OfflineClient,
  OfflineStatus as Status,
} from '~/engine/offline/offline-client';

import '../i18n';
import { offlineLabel, OfflineStatus } from './offline-status';

describe('offlineLabel', () => {
  it.each<[Status['cache'], string | null]>([
    [{ kind: 'off' }, null],
    [{ kind: 'unsupported' }, 'Not available offline in this browser'],
    [
      { kind: 'downloading', done: 999, total: 1000 },
      'Downloading for offline play: 99%',
    ],
    [{ kind: 'ready' }, 'Ready to play offline'],
    [
      { kind: 'failed', reason: 'quota' },
      'Not available offline: no storage space left',
    ],
    [
      { kind: 'failed', reason: 'network' },
      'Not available offline yet: download interrupted',
    ],
  ])('says for %o: %s', (cache, label) => {
    expect(offlineLabel(cache, 'en')).toBe(label);
  });

  it('speaks Dutch, and English where there is no translation', () => {
    expect(offlineLabel({ kind: 'ready' }, 'nl')).toBe(
      'Klaar om offline te spelen'
    );
    expect(offlineLabel({ kind: 'ready' }, 'xx')).toBe('Ready to play offline');
  });
});

describe('OfflineStatus', () => {
  let host: HTMLDivElement;
  let root: Root;
  const applyUpdate = vi.fn();
  const render = (status: Status) =>
    act(async () =>
      root.render(
        <OfflineStatus
          client={
            {
              subscribe: () => () => undefined,
              getStatus: () => status,
              applyUpdate,
            } as unknown as OfflineClient
          }
        />
      )
    );
  const find = (id: string) =>
    host.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('shows nothing without a service worker', async () => {
    await render({ cache: { kind: 'off' }, updateReady: false });
    expect(host.textContent).toBe('');
  });

  it('offers an update in place of the status, and reloads only when clicked', async () => {
    await render({ cache: { kind: 'ready' }, updateReady: true });
    expect(find('offline-status')).toBeNull();
    expect(applyUpdate).not.toHaveBeenCalled();
    act(() => find('update-ready')!.click());
    expect(applyUpdate).toHaveBeenCalledTimes(1);
  });
});
