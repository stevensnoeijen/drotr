import type { CacheState, PrecacheFile, PrecacheList } from './protocol';

const PARALLEL = 4;

/** The part of the Cache API that is used, so a test can stand in for it. */
export type FileCache = Pick<Cache, 'match' | 'put' | 'delete' | 'keys'>;

/**
 * The build's files in the browser's cache. An entry is keyed by the file's
 * URL and integrity, so versions of the app share the files that did not
 * change, and a new version installs beside the one still in use.
 */
export class OfflineCache {
  private readonly files = new Map<string, PrecacheFile>();
  private filling: Promise<void> | null = null;
  private abort: AbortController | null = null;

  constructor(
    private readonly list: PrecacheList,
    /** The app's base URL, absolute and with its trailing slash. */
    private readonly base: string,
    private readonly open: () => Promise<FileCache>,
    private readonly download: typeof fetch = (...args) => fetch(...args)
  ) {
    for (const file of [...list.shell, ...list.assets])
      this.files.set(new URL(file.path, base).href, file);
  }

  /** The app's page, which every navigation to the base URL gets. */
  private get page(): string {
    return new URL('index.html', this.base).href;
  }

  private key(url: string, file: PrecacheFile): string {
    return `${url}?v=${encodeURIComponent(file.integrity)}`;
  }

  /**
   * Downloads one file and stores it. The integrity check rejects a stale copy from a server or proxy in between.
   * `reload` skips the browser's HTTP cache: once the page has played a film or music, that holds a partial copy,
   * and a revalidated request then comes back as a 206, which the cache refuses.
   */
  private async store(
    cache: FileCache,
    file: PrecacheFile,
    signal?: AbortSignal
  ): Promise<void> {
    const url = new URL(file.path, this.base).href;
    const response = await this.download(url, {
      integrity: file.integrity,
      cache: 'reload',
      signal,
    });
    if (response.status !== 200) throw new Error(`${file.path}: HTTP ${response.status}`);
    await cache.put(this.key(url, file), response);
  }

  /** Caches the whole shell, or rejects: a version is only used complete. */
  async installShell(): Promise<void> {
    const cache = await this.open();
    await Promise.all(this.list.shell.map((f) => this.store(cache, f)));
  }

  /** `ready` when every file is kept, else `idle` with how much is. Downloads nothing. */
  async status(): Promise<CacheState> {
    const cache = await this.open();
    const cached = new Set((await cache.keys()).map((r) => r.url));
    let done = 0;
    let total = 0;
    for (const [url, file] of this.files) {
      total += file.size;
      if (cached.has(this.key(url, file))) done += file.size;
    }
    return done === total ? { kind: 'ready' } : { kind: 'idle', done, total };
  }

  /** Stops a fill under way, which then reports `idle`. The files already kept stay. */
  cancel(): void {
    this.abort?.abort();
  }

  /**
   * Caches the files that are still missing, reporting the progress. Asked
   * again while it runs, it joins the run under way. Never rejects: the game
   * also plays without the cache.
   */
  fill(report: (state: CacheState) => void): Promise<void> {
    if (this.filling) return this.filling;
    const abort = new AbortController();
    this.abort = abort;
    this.filling = this.fillMissing(report, abort.signal)
      .catch(async (e: unknown) => {
        if (abort.signal.aborted) return report(await this.status());
        report({
          kind: 'failed',
          reason:
            (e as Error | null)?.name === 'QuotaExceededError'
              ? 'quota'
              : 'network',
        });
      })
      .finally(() => (this.filling = null));
    return this.filling;
  }

  private async fillMissing(
    report: (state: CacheState) => void,
    signal: AbortSignal
  ): Promise<void> {
    const cache = await this.open();
    const cached = new Set((await cache.keys()).map((r) => r.url));
    let done = 0;
    let total = 0;
    const missing: PrecacheFile[] = [];
    for (const [url, file] of this.files) {
      total += file.size;
      if (cached.has(this.key(url, file))) done += file.size;
      else missing.push(file);
    }
    if (missing.length) report({ kind: 'downloading', done, total });
    let failed = false;
    const work = async () => {
      for (
        let f = missing.shift();
        f && !failed && !signal.aborted;
        f = missing.shift()
      ) {
        try {
          await this.store(cache, f, signal);
        } catch (e) {
          failed = true;
          throw e;
        }
        done += f.size;
        if (!failed) report({ kind: 'downloading', done, total });
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, work));
    signal.throwIfAborted();
    report({ kind: 'ready' });
  }

  /**
   * Drops the files of other versions. `superseded` says whether another
   * version is being installed; it is asked after the entries are listed, so
   * the files of one that starts meanwhile are never among them.
   */
  async clean(superseded: () => boolean): Promise<void> {
    const cache = await this.open();
    const entries = await cache.keys();
    if (superseded()) return;
    const own = new Set([...this.files].map(([url, f]) => this.key(url, f)));
    await Promise.all(
      entries.filter((r) => !own.has(r.url)).map((r) => cache.delete(r))
    );
  }

  /**
   * Whether the worker answers this request. Anything else goes to the
   * network untouched, like the PR previews that are deployed under the same
   * base URL.
   */
  handles(request: Pick<Request, 'method' | 'url' | 'mode'>): boolean {
    if (request.method !== 'GET') return false;
    const url = this.plain(request.url);
    if (request.mode === 'navigate')
      return url === this.base || url === this.page;
    return (
      this.files.has(url) || url.startsWith(new URL('assets/', this.base).href)
    );
  }

  /** The cached file for a request, else what the network says. */
  async respond(request: Request): Promise<Response> {
    const cached = await this.lookup(request).catch(() => undefined);
    if (!cached) return this.download(request);
    const range = request.headers.get('range');
    return range ? partial(cached, range) : cached;
  }

  private async lookup(request: Request): Promise<Response | undefined> {
    const cache = await this.open();
    const url =
      request.mode === 'navigate' ? this.page : this.plain(request.url);
    const file = this.files.get(url);
    if (file) return cache.match(this.key(url, file));
    // A script of an earlier version, wanted by a page that is still open on it.
    return cache.match(url, { ignoreSearch: true });
  }

  private plain(url: string): string {
    const u = new URL(url);
    return u.origin + u.pathname;
  }
}

/** Answers a `Range` request out of a whole response: Safari plays no sound or film without it. */
export async function partial(
  whole: Response,
  range: string
): Promise<Response> {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match || (!match[1] && !match[2])) return whole;
  const bytes = await whole.arrayBuffer();
  const size = bytes.byteLength;
  // "-500" is the last 500 bytes.
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start > end)
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${size}` },
    });
  const headers = new Headers(whole.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  // The kept bytes are the decoded ones.
  headers.delete('Content-Encoding');
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}
