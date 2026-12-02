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

/**
 * Fog of war over a square grid of tiles, stored column-major
 * (`cells[x * size + y]`). Revealing is permanent: a tile once seen stays
 * seen. `version` goes up whenever a tile changes, so each view of the fog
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

  /** Clears every tile within `r` tiles (a disc) of (tx, ty); returns whether anything changed. */
  reveal(tx: number, ty: number, r: number): boolean {
    let changed = false;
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
        if ((x - tx) ** 2 + (y - ty) ** 2 > r * r) continue;
        const k = x * this.size + y;
        if (this.cells[k] !== Fog.Seen) {
          this.cells[k] = Fog.Seen;
          changed = true;
        }
      }
    }
    if (changed) this.version++;
    return changed;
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
