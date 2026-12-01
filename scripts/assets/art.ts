import { PNG } from 'pngjs';

import type { ArtSheetMeta } from '../../src/engine/assets/art-library';
import { decodePcx, type PcxImage } from './pcx';

/**
 * Tallest page a sheet is split into: tall sheets (BATTLE.ART is 640x9367)
 * exceed what browsers reliably decode into one texture.
 */
export const PAGE_HEIGHT = 4096;

/**
 * Palette index of the cyan sprite colour key (about RGB 0, 252, 192), or -1.
 * Each .ART file has its own palette, so the index differs per file
 * (BATTLE 37, COUNCIL 11); sprite blits use it as the source colour key
 * (`BltFast(..., DDBLTFAST_SRCCOLORKEY)` in FUN_0041bb70).
 */
export function colourKeyIndex(palette: Uint8Array): number {
  for (let k = 0; k < 256; k++) {
    const [r, g, b] = [palette[k * 3], palette[k * 3 + 1], palette[k * 3 + 2]];
    if (r < 8 && g > 240 && Math.abs(b - 192) < 6) return k;
  }
  return -1;
}

/** Palette colours as RGBA, with the colour key turned into transparency. */
export function toRgba(image: PcxImage, key: number): Uint8Array {
  const out = new Uint8Array(image.width * image.height * 4);
  const { indices, palette } = image;
  for (let i = 0; i < indices.length; i++) {
    const c = indices[i];
    out[i * 4] = palette[c * 3];
    out[i * 4 + 1] = palette[c * 3 + 1];
    out[i * 4 + 2] = palette[c * 3 + 2];
    out[i * 4 + 3] = c === key ? 0 : 255;
  }
  return out;
}

/** A lossless RGBA PNG. */
export function encodePng(
  width: number,
  height: number,
  rgba: Uint8Array
): Buffer {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba.buffer, rgba.byteOffset, width * height * 4);
  return PNG.sync.write(png, { colorType: 6 });
}

/** One converted .ART file: its index entry and the PNG pages to write. */
export interface ConvertedArt {
  meta: ArtSheetMeta & { key: number };
  pages: { file: string; png: Buffer }[];
}

/** Decodes an .ART (a PCX image) and splits it into PNG pages named `<name>-<n>.png`. */
export function convertArt(name: string, bytes: Uint8Array): ConvertedArt {
  const image = decodePcx(bytes);
  const key = colourKeyIndex(image.palette);
  const rgba = toRgba(image, key);
  const row = image.width * 4;
  const meta: ConvertedArt['meta'] = {
    width: image.width,
    height: image.height,
    key,
    pages: [],
  };
  const pages: ConvertedArt['pages'] = [];
  for (let y = 0, p = 0; y < image.height; y += PAGE_HEIGHT, p++) {
    const height = Math.min(PAGE_HEIGHT, image.height - y);
    const file = `${name}-${p}.png`;
    pages.push({
      file,
      png: encodePng(
        image.width,
        height,
        rgba.subarray(y * row, (y + height) * row)
      ),
    });
    meta.pages.push({ name: file, y, height });
  }
  return { meta, pages };
}
