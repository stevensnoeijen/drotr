/** Fog levels: what the player knows about a tile. */
export const Fog = {
  /** In sight: everything on it shows. */
  Seen: 0,
  /** The land is known, but enemies on it are hidden. */
  Known: 1,
  /** Never explored: drawn black. */
  Unexplored: 2,
} as const;
export type Fog = (typeof Fog)[keyof typeof Fog];
const LEVELS: readonly number[] = Object.values(Fog);

/**
 * Fog of war over a square grid of tiles, stored column-major
 * (`cells[x * size + y]`). Revealing lasts until `fadeSight`, which a battle calls every tick. `version` goes up whenever a tile changes, so each view of the fog
 * can tell when to redraw.
 */
export class FogGrid {
  readonly cells: Uint8Array;
  version = 0;

  constructor(
    readonly size: number,
    initial: Fog = Fog.Unexplored
  ) {
    this.cells = new Uint8Array(size * size).fill(initial);
  }

  /** The fog of a tile; tiles outside the grid read as the nearest edge tile. */
  at(tx: number, ty: number): Fog {
    const c = (v: number) => Math.min(this.size - 1, Math.max(0, v));
    return this.cells[c(tx) * this.size + c(ty)] as Fog;
  }

  /** The fog at a pixel, for tiles of `tilePx` pixels. */
  atPixel(px: number, py: number, tilePx: number): Fog {
    return this.at(Math.floor(px / tilePx), Math.floor(py / tilePx));
  }

  /**
   * Calls `visit` with the index of every tile in the bubble of radius `r` round (tx, ty): the tiles within
   * `r + 0.5` of its centre, so each edge of the bubble is at least three tiles wide and no lone tile sticks out.
   */
  private bubble(
    tx: number,
    ty: number,
    r: number,
    visit: (k: number) => void
  ): void {
    for (
      let x = Math.max(0, tx - r);
      x <= Math.min(this.size - 1, tx + r);
      x++
    ) {
      for (
        let y = Math.max(0, ty - r);
        y <= Math.min(this.size - 1, ty + r);
        y++
      ) {
        if ((x - tx) ** 2 + (y - ty) ** 2 > r * r + r) continue;
        visit(x * this.size + y);
      }
    }
  }

  /** Clears every tile in the bubble of radius `r` round (tx, ty); returns whether anything changed. */
  reveal(tx: number, ty: number, r: number): boolean {
    let changed = false;
    this.bubble(tx, ty, r, (k) => {
      if (this.cells[k] === Fog.Seen) return;
      this.cells[k] = Fog.Seen;
      changed = true;
    });
    if (changed) this.version++;
    return changed;
  }

  /** Marks every unexplored tile in the bubble of radius `r` round (tx, ty) as known land; tiles in sight or known stay as they are. Returns whether anything changed. */
  explore(tx: number, ty: number, r: number): boolean {
    let changed = false;
    this.bubble(tx, ty, r, (k) => {
      if (this.cells[k] !== Fog.Unexplored) return;
      this.cells[k] = Fog.Known;
      changed = true;
    });
    if (changed) this.version++;
    return changed;
  }

  /** Sets every tile to `f`. */
  fill(f: Fog): void {
    this.cells.fill(f);
    this.version++;
  }

  /** Every tile in sight becomes known land: what the player keeps of the land once nobody looks. */
  fadeSight(): void {
    let changed = false;
    for (let i = 0; i < this.cells.length; i++) {
      if (this.cells[i] !== Fog.Seen) continue;
      this.cells[i] = Fog.Known;
      changed = true;
    }
    if (changed) this.version++;
  }

  /** A copy of the grid, which changes on its own from here on. */
  clone(): FogGrid {
    const c = new FogGrid(this.size);
    c.cells.set(this.cells);
    return c;
  }

  /**
   * The grid as runs of equal tiles, in the order of `cells`: each run is its
   * fog level followed by its length in base 36, the runs joined by commas
   * (`1cn4` is 16384 known tiles). Short for the large even areas fog has.
   */
  encodeRuns(): string {
    const runs: string[] = [];
    for (let i = 0; i < this.cells.length;) {
      const f = this.cells[i];
      let j = i + 1;
      while (j < this.cells.length && this.cells[j] === f) j++;
      runs.push(`${f}${(j - i).toString(36)}`);
      i = j;
    }
    return runs.join(',');
  }

  /**
   * Loads a grid saved by `encodeRuns`. Tiles past the last run keep their
   * fog, runs past the end of the grid are cut off, and a run that is not a
   * fog level followed by a length is skipped.
   */
  loadRuns(encoded: string): void {
    let i = 0;
    for (const run of encoded.split(',')) {
      const f = Number(run[0]);
      const n = parseInt(run.slice(1), 36);
      if (!LEVELS.includes(f) || !(n > 0)) continue;
      const end = Math.min(this.cells.length, i + n);
      this.cells.fill(f, i, end);
      i = end;
      if (i >= this.cells.length) break;
    }
    this.version++;
  }

  /** The grid as base64 of one byte per tile, for saves. */
  encode(): string {
    let s = '';
    for (let i = 0; i < this.cells.length; i += 0x2000) {
      s += String.fromCharCode(...this.cells.subarray(i, i + 0x2000));
    }
    return btoa(s);
  }

  /** Loads a grid saved by `encode` (extra bytes are ignored). */
  load(encoded: string): void {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    this.cells.set(bytes.subarray(0, this.cells.length));
    this.version++;
  }
}
