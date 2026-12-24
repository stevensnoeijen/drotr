import { describe, expect, it, vi } from 'vitest';

import { OfflineCache, partial, type FileCache } from './offline-cache';
import type { CacheState, PrecacheFile, PrecacheList } from './protocol';

const BASE = 'https://host.test/game/';

const file = (path: string, version = '1', size = 10): PrecacheFile => ({
  path,
  integrity: `sha256-${version}+/=`,
  size,
});

/** A `Cache` in memory, with the URL as the key. */
class MemoryCache {
  entries = new Map<string, Response>();
  private url(r: RequestInfo | URL) {
    return r instanceof Request ? r.url : new URL(String(r)).href;
  }
  match(r: RequestInfo | URL, options?: CacheQueryOptions) {
    const url = this.url(r);
    const key = options?.ignoreSearch
      ? [...this.entries.keys()].find((k) => k.split('?')[0] === url)
      : url;
    return Promise.resolve(this.entries.get(key ?? '')?.clone());
  }
  put(r: RequestInfo | URL, response: Response) {
    this.entries.set(this.url(r), response);
    return Promise.resolve();
  }
  delete(r: RequestInfo | URL) {
    return Promise.resolve(this.entries.delete(this.url(r)));
  }
  keys() {
    return Promise.resolve([...this.entries.keys()].map((k) => new Request(k)));
  }
}

const setup = (list: Partial<PrecacheList>, memory = new MemoryCache()) => {
  const download = vi.fn((url: RequestInfo | URL) =>
    Promise.resolve(
      new Response(`net:${url instanceof Request ? url.url : String(url)}`)
    )
  );
  const cache = new OfflineCache(
    { shell: [], assets: [], ...list },
    BASE,
    () => Promise.resolve(memory as unknown as FileCache),
    download as typeof fetch
  );
  return { cache, memory, download };
};

const fill = async (cache: OfflineCache) => {
  const states: CacheState[] = [];
  await cache.fill((s) => states.push(s));
  return states;
};

const request = (path: string, init?: RequestInit) =>
  new Request(new URL(path, BASE), init);
const navigation = (path: string) =>
  ({
    method: 'GET',
    mode: 'navigate',
    url: BASE + path,
    headers: new Headers(),
  }) as Request;

describe('OfflineCache', () => {
  it('installs only when every file of the shell arrived, checked by its integrity', async () => {
    const { cache, memory, download } = setup({
      shell: [file('index.html'), file('assets/index-a.js')],
    });
    await cache.installShell();
    expect(memory.entries.size).toBe(2);
    expect(download).toHaveBeenCalledWith(`${BASE}index.html`, {
      integrity: 'sha256-1+/=',
      cache: 'reload',
    });
    download.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(cache.installShell()).rejects.toThrow('index.html: HTTP 404');
    // A partial response (from a range the page asked for) is not the whole file.
    download.mockResolvedValueOnce(new Response('x', { status: 206 }));
    await expect(cache.installShell()).rejects.toThrow('index.html: HTTP 206');
  });

  it('says what is kept without downloading, and stops a fill on cancel', async () => {
    const { cache, download } = setup({
      assets: [
        { path: 'assets/a', integrity: 'sha256-a', size: 10 },
        { path: 'assets/b', integrity: 'sha256-b', size: 30 },
      ],
    });
    expect(await cache.status()).toEqual({ kind: 'idle', done: 0, total: 40 });
    expect(download).not.toHaveBeenCalled();
    const states: CacheState[] = [];
    const run = cache.fill((s) => states.push(s));
    cache.cancel();
    await run;
    expect(states.at(-1)).toEqual({
      kind: 'idle',
      done: expect.any(Number),
      total: 40,
    });
  });

  it('fills in the missing files and reports the bytes there are', async () => {
    const list = {
      shell: [file('index.html', '1', 20)],
      assets: [file('assets/shared/a', '1', 30), file('assets/shared/b')],
    };
    const { cache, download } = setup(list);
    await cache.installShell();
    download.mockClear();
    const states = await fill(cache);
    expect(states[0]).toEqual({ kind: 'downloading', done: 20, total: 60 });
    expect(states.at(-2)).toEqual({ kind: 'downloading', done: 60, total: 60 });
    expect(states.at(-1)).toEqual({ kind: 'ready' });
    expect(download).toHaveBeenCalledTimes(2);
    // Nothing is left to do the next time.
    expect(await fill(cache)).toEqual([{ kind: 'ready' }]);
    expect(download).toHaveBeenCalledTimes(2);
  });

  it('joins a run under way', async () => {
    const { cache, download } = setup({ assets: [file('assets/shared/a')] });
    await Promise.all([fill(cache), fill(cache)]);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('downloads only what changed in a new version', async () => {
    const same = file('assets/shared/same');
    const { cache, memory } = setup({
      assets: [same, file('assets/shared/changed', '1')],
    });
    await fill(cache);
    const next = setup(
      { assets: [same, file('assets/shared/changed', '2')] },
      memory
    );
    await fill(next.cache);
    expect(next.download.mock.calls.map(([url]) => url)).toEqual([
      `${BASE}assets/shared/changed`,
    ]);
    // Both versions are kept until the old one is out of use.
    expect(memory.entries.size).toBe(3);
    await next.cache.clean(() => true);
    expect(memory.entries.size).toBe(3);
    await next.cache.clean(() => false);
    expect(memory.entries.size).toBe(2);
    expect(await fill(next.cache)).toEqual([{ kind: 'ready' }]);
  });

  it('reports a full storage and a lost connection instead of failing, and goes on when asked again', async () => {
    const { cache, memory, download } = setup({
      assets: [file('assets/shared/a')],
    });
    vi.spyOn(memory, 'put').mockRejectedValueOnce(
      new DOMException('full', 'QuotaExceededError')
    );
    expect((await fill(cache)).at(-1)).toEqual({
      kind: 'failed',
      reason: 'quota',
    });
    download.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect((await fill(cache)).at(-1)).toEqual({
      kind: 'failed',
      reason: 'network',
    });
    expect((await fill(cache)).at(-1)).toEqual({ kind: 'ready' });
  });

  it('answers the page and the listed files, and leaves the rest to the network', () => {
    const { cache } = setup({ shell: [file('index.html'), file('a.ico')] });
    expect(cache.handles(navigation(''))).toBe(true);
    expect(cache.handles(navigation('?screen=menu'))).toBe(true);
    expect(cache.handles(request('a.ico'))).toBe(true);
    expect(cache.handles(request('a.ico', { method: 'POST' }))).toBe(false);
    // PR previews and the coverage report are deployed under the same base URL.
    expect(cache.handles(navigation('pr-preview/pr-1/'))).toBe(false);
    expect(cache.handles(request('pr-preview/pr-1/assets/x.js'))).toBe(false);
    expect(cache.handles(request('sw.js'))).toBe(false);
  });

  it('serves the kept copy, and the network where there is none', async () => {
    const { cache, download } = setup({
      shell: [file('index.html')],
      assets: [file('assets/shared/a')],
    });
    await cache.installShell();
    download.mockClear();
    const page = await cache.respond(navigation('?screen=menu'));
    expect(await page.text()).toBe(`net:${BASE}index.html`);
    expect(download).not.toHaveBeenCalled();
    await cache.respond(request('assets/shared/a'));
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('still has the scripts of the version before, for a page left open on it', async () => {
    const old = setup({ shell: [file('assets/old.js')] });
    await old.cache.installShell();
    const { cache, download } = setup({}, old.memory);
    const wanted = request('assets/old.js');
    expect(cache.handles(wanted)).toBe(true);
    await cache.respond(wanted);
    expect(download).not.toHaveBeenCalled();
  });
});

describe('partial', () => {
  const whole = () => new Response('0123456789');
  it.each([
    ['bytes=0-', '0123456789', 'bytes 0-9/10'],
    ['bytes=2-4', '234', 'bytes 2-4/10'],
    ['bytes=8-99', '89', 'bytes 8-9/10'],
    ['bytes=-3', '789', 'bytes 7-9/10'],
  ])('answers %s', async (range, body, header) => {
    const r = await partial(whole(), range);
    expect(r.status).toBe(206);
    expect(r.headers.get('Content-Range')).toBe(header);
    expect(await r.text()).toBe(body);
  });

  it('refuses a range past the end and ignores one it does not know', async () => {
    expect((await partial(whole(), 'bytes=10-')).status).toBe(416);
    expect((await partial(whole(), 'bytes=0-1,4-5')).status).toBe(200);
  });
});
