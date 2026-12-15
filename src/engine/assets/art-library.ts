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

/**
 * Rows of a sheet that share one GPU texture. Small enough for any GPU's
 * texture limit, which a whole tall sheet may exceed.
 */
export const BAND_ROWS = 4096;

/**
 * The band of rows a rectangle lies in and the rectangle relative to the
 * band's top, or undefined if it straddles two bands.
 */
export function inBand(r: Rect): { band: number; local: Rect } | undefined {
  const band = Math.floor(r.y / BAND_ROWS);
  if (Math.floor((r.y + r.h - 1) / BAND_ROWS) !== band) return undefined;
  return { band, local: { ...r, y: r.y - band * BAND_ROWS } };
}

/**
 * Art sheets reassembled from their PNG pages into one canvas each (tall
 * sheets are split into pages to stay under browser texture limits). Crops
 * and textures of a rectangle are cached, so the same sprite is cut once.
 */
export class ArtLibrary<Name extends string = string> {
  private crops = new Map<string, HTMLCanvasElement>();
  private textures = new Map<string, Texture>();
  private bands = new Map<string, Texture>();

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
   * sheet. Rectangles share the texture of their band of rows, so sprites
   * from one sheet batch into a few draw calls instead of one texture bind
   * each; one straddling two bands gets a texture of its own.
   */
  texture(sheet: Name, r: Rect): Texture {
    const k = cropKey(sheet, r);
    let t = this.textures.get(k);
    if (!t) {
      const b = inBand(r);
      if (b) {
        t = new Texture({
          source: this.band(sheet, b.band).source,
          frame: new Rectangle(b.local.x, b.local.y, b.local.w, b.local.h),
        });
      } else {
        t = Texture.from(this.crop(sheet, r));
        t.source.scaleMode = 'nearest';
      }
      this.textures.set(k, t);
    }
    return t;
  }

  /** The texture of one band of rows of a sheet, cut when first needed. */
  private band(sheet: Name, band: number): Texture {
    const k = `${sheet}#${band}`;
    let t = this.bands.get(k);
    if (!t) {
      const top = band * BAND_ROWS;
      const rows = Math.min(BAND_ROWS, this.sheets[sheet].height - top);
      t = Texture.from(
        this.crop(sheet, { x: 0, y: top, w: this.sheets[sheet].width, h: rows })
      );
      t.source.scaleMode = 'nearest';
      this.bands.set(k, t);
    }
    return t;
  }
}
