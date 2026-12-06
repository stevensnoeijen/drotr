import { Texture } from 'pixi.js';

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

/**
 * Art sheets reassembled from their PNG pages into one canvas each (tall
 * sheets are split into pages to stay under browser texture limits). Crops
 * and textures of a rectangle are cached, so the same sprite is cut once.
 */
export class ArtLibrary<Name extends string = string> {
  private crops = new Map<string, HTMLCanvasElement>();
  private textures = new Map<string, Texture>();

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

  /** A pixel-exact (nearest-neighbour) Pixi texture of one rectangle of a sheet. */
  texture(sheet: Name, r: Rect): Texture {
    const k = cropKey(sheet, r);
    let t = this.textures.get(k);
    if (!t) {
      t = Texture.from(this.crop(sheet, r));
      t.source.scaleMode = 'nearest';
      this.textures.set(k, t);
    }
    return t;
  }
}
