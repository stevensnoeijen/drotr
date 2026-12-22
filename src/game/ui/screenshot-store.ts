/**
 * The screenshots F9 takes, kept in the browser (IndexedDB: a PNG is too big for localStorage), so the main menu
 * can show them. They stay until the player deletes them.
 */

export interface StoredScreenshot {
  id: number;
  name: string;
  /** When it was taken, in ms since 1970. */
  taken: number;
  png: Blob;
}

const DB = 'drotr-screenshots';
const STORE = 'shots';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore(STORE, {
        keyPath: 'id',
        autoIncrement: true,
      });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Runs one request in a transaction and gives its result; the database is closed after. */
async function run<T>(
  mode: IDBTransactionMode,
  make: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = make(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

/** Keeps a picture; resolves to false where the browser keeps nothing (private window, storage full or blocked). */
export async function addScreenshot(name: string, png: Blob): Promise<boolean> {
  try {
    await run('readwrite', (s) => s.add({ name, taken: Date.now(), png }));
    return true;
  } catch {
    return false;
  }
}

/** Every kept picture, the newest first. */
export async function listScreenshots(): Promise<StoredScreenshot[]> {
  try {
    const all = await run('readonly', (s) => s.getAll());
    return (all as StoredScreenshot[]).sort((a, b) => b.id - a.id);
  } catch {
    return [];
  }
}

export async function deleteScreenshot(id: number): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(id));
  } catch {
    // Nothing kept, nothing to delete.
  }
}

/** The file name a picture downloads as: when it was taken, in local time, e.g. `Screenshot 2026-12-22 22-41-05.png`. */
export function downloadName(taken: number): string {
  const d = new Date(taken);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    `Screenshot ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ` +
    `${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}.png`
  );
}

/** Hands a picture to the player as a file download. */
export function downloadPng(name: string, png: Blob): void {
  const url = URL.createObjectURL(png);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
