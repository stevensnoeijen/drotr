import { Rectangle, Texture } from 'pixi.js';

/** A rectangle of an art sheet, in pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The rectangle from (l, t) to (r, b), right and bottom exclusive. */
export const rect = (l: number, t: number, r: number, b: number): Rect => ({
  x: l,
  y: t,
  w: r - l,
  h: b - t,
});

/** One sheet in the art index: its size and the PNG pages it was split into. */
export interface ArtSheetMeta {
  width: number;
  height: number;
  pages: { name: string; y: number; height: number }[];
}

/** The art index: sheet name to its pages. */
export type ArtIndex = Record<string, ArtSheetMeta>;

/** Cache key of a crop. */
const cropKey = (sheet: string, r: Rect) =>
  `${sheet}:${r.x},${r.y},${r.w},${r.h}`;

/** Side of an atlas page, in pixels. Small enough for any GPU's texture limit. */
export const PAGE_SIZE = 2048;

/** Pixels of extruded edge around every rectangle on an atlas page. */
export const PAD = 1;

/** Where a rectangle landed on an atlas page. */
export interface Placement {
  page: number;
  x: number;
  y: number;
}

/**
 * Packs rectangles onto square pages in rows (shelves), leaving `PAD` pixels
 * around each, in the order they are asked for. A page's row is as tall as the
 * first rectangle placed in it; later ones that fit go beside it.
 */
export class ShelfPacker {
  private pages: { x: number; y: number; shelf: number }[] = [];

  constructor(private readonly size = PAGE_SIZE) {}

  /** Number of pages used so far. */
  get pageCount(): number {
    return this.pages.length;
  }

  /** Where the top-left pixel of a `w` by `h` rectangle goes, or undefined if it can never fit on a page. */
  place(w: number, h: number): Placement | undefined {
    const pw = w + 2 * PAD;
    const ph = h + 2 * PAD;
    if (pw > this.size || ph > this.size) return undefined;
    for (let i = 0; ; i++) {
      const page = (this.pages[i] ??= { x: 0, y: 0, shelf: 0 });
      // Start a new shelf when this one is full or too short.
      if (page.x + pw > this.size || (page.x > 0 && ph > page.shelf)) {
        page.y += page.shelf;
        page.x = 0;
        page.shelf = 0;
      }
      if (page.y + ph > this.size) continue;
      const at = { page: i, x: page.x + PAD, y: page.y + PAD };
      page.x += pw;
      page.shelf = Math.max(page.shelf, ph);
      return at;
    }
  }
}

/** One canvas `drawImage` call: source rectangle to destination rectangle. */
export interface Blit {
  src: Rect;
  dst: Rect;
}

/**
 * The draws that put rectangle `r` of a sheet at (x, y) on a page and extrude
 * its edge pixels `PAD` pixels outwards, so a sample just past its frame reads
 * its own colour rather than a neighbour's.
 */
export function extrudedBlits(r: Rect, x: number, y: number): Blit[] {
  const out: Blit[] = [{ src: r, dst: { x, y, w: r.w, h: r.h } }];
  const edge = (sx: number, sw: number, dx: number, dw: number) => [
    { sx, sw, dx, dw },
  ];
  const xs = [
    ...edge(r.x, 1, x - PAD, PAD),
    ...edge(r.x, r.w, x, r.w),
    ...edge(r.x + r.w - 1, 1, x + r.w, PAD),
  ];
  const ys = [
    ...edge(r.y, 1, y - PAD, PAD),
    ...edge(r.y, r.h, y, r.h),
    ...edge(r.y + r.h - 1, 1, y + r.h, PAD),
  ];
  for (const [i, v] of ys.entries())
    for (const [j, h] of xs.entries()) {
      if (i === 1 && j === 1) continue; // the body, already drawn
      out.push({
        src: { x: h.sx, y: v.sx, w: h.sw, h: v.sw },
        dst: { x: h.dx, y: v.dx, w: h.dw, h: v.dw },
      });
    }
  return out;
}

/**
 * Art sheets reassembled from their PNG pages into one canvas each (tall
 * sheets are split into pages to stay under browser texture limits). Crops
 * and textures of a rectangle are cached, so the same sprite is cut once.
 */
export class ArtLibrary<Name extends string = string> {
  private crops = new Map<string, HTMLCanvasElement>();
  private textures = new Map<string, Texture>();
  private packers = new Map<string, ShelfPacker>();
  private pages = new Map<
    string,
    { canvas: HTMLCanvasElement; tex: Texture }
  >();

  private constructor(
    private readonly sheets: Record<Name, HTMLCanvasElement>
  ) {}

  /** Loads the sheets `names` listed in `indexFile`, with their pages; `url` maps a file name to its URL. */
  static async load<Name extends string>(
    url: (file: string) => string,
    names: readonly Name[],
    indexFile = 'art.json'
  ): Promise<ArtLibrary<Name>> {
    const index = (await (await fetch(url(indexFile))).json()) as ArtIndex;
    const sheets = {} as Record<Name, HTMLCanvasElement>;
    await Promise.all(
      names.map(async (name) => {
        const meta = index[name];
        if (!meta)
          throw new Error(`art sheet "${name}" is not in ${indexFile}`);
        const canvas = document.createElement('canvas');
        canvas.width = meta.width;
        canvas.height = meta.height;
        const ctx = canvas.getContext('2d')!;
        await Promise.all(
          meta.pages.map(async (page) => {
            const img = new Image();
            img.src = url(page.name);
            await img.decode();
            ctx.drawImage(img, 0, page.y);
          })
        );
        sheets[name] = canvas;
      })
    );
    return new ArtLibrary(sheets);
  }

  /** Height of a sheet in pixels. */
  height(sheet: Name): number {
    return this.sheets[sheet].height;
  }

  /** A canvas holding one rectangle of a sheet. */
  crop(sheet: Name, r: Rect): HTMLCanvasElement {
    const k = cropKey(sheet, r);
    let c = this.crops.get(k);
    if (!c) {
      c = document.createElement('canvas');
      c.width = r.w;
      c.height = r.h;
      c.getContext('2d')!.drawImage(
        this.sheets[sheet],
        r.x,
        r.y,
        r.w,
        r.h,
        0,
        0,
        r.w,
        r.h
      );
      this.crops.set(k, c);
    }
    return c;
  }

  /**
   * A pixel-exact (nearest-neighbour) Pixi texture of one rectangle of a
   * sheet. Rectangles are copied, with their edge pixels extruded one pixel,
   * onto shared atlas pages, so sprites from one sheet batch into a few draw
   * calls and sampling at a non-whole zoom never reads a neighbouring sprite's
   * art. One too big for a page gets a texture of its own.
   */
  texture(sheet: Name, r: Rect): Texture {
    const k = cropKey(sheet, r);
    let t = this.textures.get(k);
    if (!t) {
      let packer = this.packers.get(sheet);
      if (!packer) this.packers.set(sheet, (packer = new ShelfPacker()));
      const at = packer.place(r.w, r.h);
      if (at) {
        const page = this.page(sheet, at.page);
        const ctx = page.canvas.getContext('2d')!;
        for (const { src, dst } of extrudedBlits(r, at.x, at.y))
          ctx.drawImage(
            this.sheets[sheet],
            src.x,
            src.y,
            src.w,
            src.h,
            dst.x,
            dst.y,
            dst.w,
            dst.h
          );
        page.tex.source.update(); // re-uploaded before the next draw
        t = new Texture({
          source: page.tex.source,
          frame: new Rectangle(at.x, at.y, r.w, r.h),
        });
      } else {
        t = Texture.from(this.crop(sheet, r));
        t.source.scaleMode = 'nearest';
      }
      this.textures.set(k, t);
    }
    return t;
  }

  /** One atlas page of a sheet, created empty when first needed. */
  private page(sheet: Name, n: number) {
    const k = `${sheet}#${n}`;
    let p = this.pages.get(k);
    if (!p) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PAGE_SIZE;
      const tex = Texture.from(canvas);
      tex.source.scaleMode = 'nearest';
      this.pages.set(k, (p = { canvas, tex }));
    }
    return p;
  }
}
