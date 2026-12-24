import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OfflineClient } from './offline-client';
import type { CacheState } from './protocol';

class FakeWorker extends EventTarget {
  state = 'installing';
  postMessage = vi.fn();
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  active: FakeWorker | null = new FakeWorker();
  update = vi.fn(() => Promise.resolve());
  /** The browser found a new worker, which installs and then waits. */
  install() {
    const worker = (this.installing = new FakeWorker());
    this.dispatchEvent(new Event('updatefound'));
    this.installing = null;
    this.waiting = worker;
    worker.become('installed');
    return worker;
  }
}

class FakeContainer extends EventTarget {
  registration = new FakeRegistration();
  ready = Promise.resolve(this.registration);
  controller: object | null = {};
  startMessages = vi.fn();
  register = vi.fn(() => Promise.resolve(this.registration));
  report(state: CacheState) {
    this.dispatchEvent(
      new MessageEvent('message', { data: { type: 'cache-state', state } })
    );
  }
}

describe('OfflineClient', () => {
  let container: FakeContainer;
  const reload = vi.fn();
  const create = () =>
    new OfflineClient(
      () => container as unknown as ServiceWorkerContainer,
      reload
    );
  beforeEach(() => {
    vi.useFakeTimers();
    container = new FakeContainer();
    reload.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('is off until started, and unsupported where there is no worker', async () => {
    expect(create().getStatus()).toEqual({
      cache: { kind: 'off' },
      updateReady: false,
    });
    const without = new OfflineClient(() => undefined);
    await without.start('/sw.js');
    expect(without.getStatus().cache).toEqual({ kind: 'unsupported' });
    container.register.mockRejectedValueOnce(new Error('denied'));
    const refused = create();
    await refused.start('/sw.js');
    expect(refused.getStatus().cache).toEqual({ kind: 'unsupported' });
  });

  it('asks the worker to go on until everything is there, and shows what it reports', async () => {
    const client = create();
    const changed = vi.fn();
    client.subscribe(changed);
    await client.start('/sw.js');
    const { postMessage } = container.registration.active!;
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'fill' });
    container.report({ kind: 'failed', reason: 'network' });
    expect(changed).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(postMessage).toHaveBeenCalledTimes(2);
    container.report({ kind: 'ready' });
    expect(client.getStatus().cache).toEqual({ kind: 'ready' });
    vi.advanceTimersByTime(60_000);
    expect(postMessage).toHaveBeenCalledTimes(2);
  });

  it('does not ask again when the storage is full', async () => {
    await create().start('/sw.js');
    container.report({ kind: 'failed', reason: 'quota' });
    vi.advanceTimersByTime(60_000);
    expect(container.registration.active!.postMessage).toHaveBeenCalledTimes(1);
  });

  it('tells of an update once it is installed, and never reloads by itself', async () => {
    const client = create();
    await client.start('/sw.js');
    expect(client.getStatus().updateReady).toBe(false);
    container.registration.install();
    expect(client.getStatus().updateReady).toBe(true);
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
  });

  it('tells of an update that waited since an earlier visit', async () => {
    container.registration.waiting = new FakeWorker();
    const client = create();
    await client.start('/sw.js');
    expect(client.getStatus().updateReady).toBe(true);
  });

  it('does not take the first visit for an update', async () => {
    container.controller = null;
    const client = create();
    await client.start('/sw.js');
    container.registration.install();
    expect(client.getStatus().updateReady).toBe(false);
  });

  it('reloads on request, once the new version is in use', async () => {
    const client = create();
    await client.start('/sw.js');
    const worker = container.registration.install();
    client.applyUpdate();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'activate' });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledTimes(1);
    // Another tab was first: the new version is in use already.
    container.registration.waiting = null;
    client.applyUpdate();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('looks for a new deploy every hour', async () => {
    await create().start('/sw.js');
    vi.advanceTimersByTime(60 * 60_000);
    expect(container.registration.update).toHaveBeenCalledTimes(1);
  });
});
