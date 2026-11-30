import fs from 'node:fs'; import { decodePcx, encodePng, indexedToRgba } from './formats.mjs';
const [, , file, y0, h, out] = process.argv;
const img = decodePcx(fs.readFileSync(file)); const W = img.width, H = +h;
const sub = { ...img, height: H, pixels: img.pixels.subarray(+y0 * W, (+y0 + H) * W) };
fs.writeFileSync(out, encodePng(W, H, indexedToRgba(sub)));
