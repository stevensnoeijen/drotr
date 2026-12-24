/** What the page and its service worker tell each other, and the list the build gives the worker. */

/** A file of the build that is kept for playing offline. */
export interface PrecacheFile {
  /** Path under the app's base URL, e.g. `assets/shared/gamedata.json`. */
  path: string;
  /** Subresource integrity of its bytes, which also names this version of it in the cache. */
  integrity: string;
  /** Bytes, to report progress by. */
  size: number;
}

export interface PrecacheList {
  /** The app itself: page, scripts, styles, fonts, icons. Cached before the worker takes over. */
  shell: PrecacheFile[];
  /** The game's art, maps, sound and films. Cached in the background while the page is open. */
  assets: PrecacheFile[];
}

/** How far the files for playing offline are. */
export type CacheState =
  /** Not all there, and nothing is being downloaded: the player has to ask for it. `done` of `total` bytes are kept. */
  | { kind: 'idle'; done: number; total: number }
  | { kind: 'downloading'; done: number; total: number }
  | { kind: 'ready' }
  /** `quota`: the browser has no room for the files, so asking again is no use. */
  | { kind: 'failed'; reason: 'quota' | 'network' };

/**
 * Page to worker: `status` reports the `CacheState` without downloading;
 * `fill` caches what is missing and reports the progress; `cancel` stops a
 * fill under way (what is kept stays); `activate` puts a waiting version in use.
 */
export type WorkerRequest =
  | { type: 'status' }
  | { type: 'fill' }
  | { type: 'cancel' }
  | { type: 'activate' };

/** Worker to page. */
export interface WorkerReport {
  type: 'cache-state';
  state: CacheState;
}
