/**
 * The service worker, which makes the app load and play offline. The offline
 * build plugin bundles it into `sw.js` beside the app, with the list of files
 * to keep, so every deploy has a different worker and the browser sees the
 * update.
 */
import { OfflineCache } from './offline-cache';
import type { PrecacheList, WorkerReport, WorkerRequest } from './protocol';

declare const __PRECACHE__: PrecacheList;

/** What is used of the worker's global scope: its types clash with the DOM's, which the rest of the app has. */
interface WaitableEvent extends Event {
  waitUntil(work: Promise<unknown>): void;
}
interface WorkerScope {
  registration: ServiceWorkerRegistration;
  clients: {
    claim(): Promise<void>;
    matchAll(options: {
      type: 'window';
      includeUncontrolled: boolean;
    }): Promise<{ postMessage(message: WorkerReport): void }[]>;
  };
  skipWaiting(): Promise<void>;
  addEventListener(
    type: 'install' | 'activate',
    listener: (e: WaitableEvent) => void
  ): void;
  addEventListener(
    type: 'message',
    listener: (e: WaitableEvent & { data: WorkerRequest }) => void
  ): void;
  addEventListener(
    type: 'fetch',
    listener: (
      e: WaitableEvent & {
        request: Request;
        respondWith(response: Promise<Response>): void;
      }
    ) => void
  ): void;
}
const worker = globalThis as unknown as WorkerScope;

const base = worker.registration.scope;
// Other apps on the same origin have caches of their own.
const cache = new OfflineCache(__PRECACHE__, base, () =>
  caches.open(`offline:${base}`)
);

const pages = () =>
  worker.clients.matchAll({ type: 'window', includeUncontrolled: true });

const report = (state: WorkerReport['state']) =>
  pages().then((all) => {
    for (const page of all) page.postMessage({ type: 'cache-state', state });
  });

/** Drops what earlier versions left, unless another page may still be open on one of them. */
async function clean() {
  if ((await pages()).length > 1) return;
  const { registration } = worker;
  await cache.clean(() => !!(registration.installing ?? registration.waiting));
}

worker.addEventListener('install', (e) => e.waitUntil(cache.installShell()));
// The first visit's page gets its worker right away, so it can go offline without a reload.
worker.addEventListener('activate', (e) => e.waitUntil(worker.clients.claim()));
worker.addEventListener('message', (e) => {
  if (e.data.type === 'activate') e.waitUntil(worker.skipWaiting());
  else if (e.data.type === 'cancel') cache.cancel();
  else if (e.data.type === 'status')
    e.waitUntil(
      cache
        .status()
        .then(report)
        .catch(() => undefined)
    );
  else
    e.waitUntil(
      clean()
        .catch(() => undefined)
        .then(() => cache.fill((state) => void report(state)))
    );
});
worker.addEventListener('fetch', (e) => {
  if (cache.handles(e.request)) e.respondWith(cache.respond(e.request));
});
