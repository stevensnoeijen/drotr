import type { CacheState, WorkerReport, WorkerRequest } from './protocol';

/**
 * How often the worker is asked to go on. A browser stops a worker that is
 * busy for minutes on end, and every message gives it new time.
 */
const ASK_MS = 15_000;
/** How often a page that stays open looks for a new deploy; opening the app always does. */
const UPDATE_MS = 60 * 60_000;

export interface OfflineStatus {
  /** `off` without a service worker (development, PR previews); `unsupported` where the browser has none. */
  cache: CacheState | { kind: 'off' } | { kind: 'unsupported' };
  /** A newer version of the app is installed and waits for a reload. */
  updateReady: boolean;
}

/** The page's side of playing offline: registers the worker and keeps the status to show. */
export class OfflineClient {
  private status: OfflineStatus = {
    cache: { kind: 'off' },
    updateReady: false,
  };
  private readonly listeners = new Set<() => void>();
  private registration: ServiceWorkerRegistration | null = null;

  constructor(
    private readonly container: () => ServiceWorkerContainer | undefined = () =>
      navigator.serviceWorker,
    private readonly reload: () => void = () => location.reload()
  ) {}

  /** For `useSyncExternalStore`, as is `getStatus`. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getStatus = (): OfflineStatus => this.status;

  private set(change: Partial<OfflineStatus>) {
    this.status = { ...this.status, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Registers the worker at `url`. Without one the game just stays online-only. */
  async start(url: string): Promise<void> {
    const container = this.container();
    if (!container) return this.set({ cache: { kind: 'unsupported' } });
    container.addEventListener('message', (e: MessageEvent<WorkerReport>) => {
      if (e.data?.type === 'cache-state') this.set({ cache: e.data.state });
    });
    // Messages sent before the page has loaded wait for this.
    container.startMessages();
    try {
      this.registration = await container.register(url);
    } catch {
      return this.set({ cache: { kind: 'unsupported' } });
    }
    this.watchUpdates(container, this.registration);
    this.askToFill(await container.ready);
  }

  private askToFill(registration: ServiceWorkerRegistration) {
    const ask = () => {
      const { cache } = this.status;
      if (
        cache.kind === 'ready' ||
        (cache.kind === 'failed' && cache.reason === 'quota')
      )
        return clearInterval(timer);
      const request: WorkerRequest = { type: 'fill' };
      registration.active?.postMessage(request);
    };
    const timer = setInterval(ask, ASK_MS);
    ask();
  }

  private watchUpdates(
    container: ServiceWorkerContainer,
    registration: ServiceWorkerRegistration
  ) {
    // Installed on an earlier visit, or by another tab.
    if (registration.waiting) this.set({ updateReady: true });
    const watch = (installing: ServiceWorker | null) =>
      installing?.addEventListener('statechange', () => {
        // Without a controller this is the first visit's worker, not an update.
        if (installing.state === 'installed' && container.controller)
          this.set({ updateReady: true });
      });
    watch(registration.installing);
    registration.addEventListener('updatefound', () =>
      watch(registration.installing)
    );
    setInterval(
      () => void registration.update().catch(() => undefined),
      UPDATE_MS
    );
  }

  /** Reloads into the new version. Only ever on the player's request, as it ends a battle under way. */
  readonly applyUpdate = (): void => {
    const waiting = this.registration?.waiting;
    // Another tab already put it in use.
    if (!waiting) return this.reload();
    this.container()?.addEventListener('controllerchange', this.reload, {
      once: true,
    });
    const request: WorkerRequest = { type: 'activate' };
    waiting.postMessage(request);
  };
}

export const offline = new OfflineClient();
