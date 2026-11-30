import { Texture } from 'pixi.js';

interface ArtMeta { width: number; height: number; key: number; pages: { name: string; y: number; height: number }[] }
export type ArtName = 'battle' | 'council' | 'credits' | 'demo' | 'loading' | 'menu';
export interface Rect { x: number; y: number; w: number; h: number }
export const rect = (l: number, t: number, r: number, b: number): Rect => ({ x: l, y: t, w: r - l, h: b - t });

/** Decoded .ART images (PNG pages from build-assets) reassembled into canvases; crops are cached. */
export class ArtLibrary {
  private crops = new Map<string, HTMLCanvasElement>();
  private textures = new Map<string, Texture>();
  private constructor(private readonly sheets: Record<ArtName, HTMLCanvasElement>) {}

  static async load(base: string, names: ArtName[]): Promise<ArtLibrary> {
    const meta: Record<string, ArtMeta> = await (await fetch(`${base}/art.json`)).json();
    const sheets = {} as Record<ArtName, HTMLCanvasElement>;
    await Promise.all(names.map(async (n) => {
      const m = meta[n]; const c = document.createElement('canvas'); c.width = m.width; c.height = m.height;
      const ctx = c.getContext('2d')!;
      await Promise.all(m.pages.map(async (p) => { const img = new Image(); img.src = `${base}/${p.name}`; await img.decode(); ctx.drawImage(img, 0, p.y); }));
      sheets[n] = c;
    }));
    return new ArtLibrary(sheets);
  }
  height(n: ArtName) { return this.sheets[n].height; }
  crop(n: ArtName, r: Rect): HTMLCanvasElement {
    const k = `${n}:${r.x},${r.y},${r.w},${r.h}`; let c = this.crops.get(k);
    if (!c) { c = document.createElement('canvas'); c.width = r.w; c.height = r.h; c.getContext('2d')!.drawImage(this.sheets[n], r.x, r.y, r.w, r.h, 0, 0, r.w, r.h); this.crops.set(k, c); }
    return c;
  }
  texture(n: ArtName, r: Rect): Texture {
    const k = `${n}:${r.x},${r.y},${r.w},${r.h}`; let t = this.textures.get(k);
    if (!t) { t = Texture.from(this.crop(n, r)); t.source.scaleMode = 'nearest'; this.textures.set(k, t); }
    return t;
  }
}
