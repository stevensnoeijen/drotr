import fs from 'node:fs'; import { decodePcx, decodeMap, encodePng } from './formats.mjs';
const [, , artFile, mapFile, out, scaleArg] = process.argv;
const art = decodePcx(fs.readFileSync(artFile)); const map = decodeMap(fs.readFileSync(mapFile));
const S = +(scaleArg || 4), T = 40, N = 128, W = N * T / S;
const rgba = new Uint8Array(W * W * 4);
for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
  const t = map.tiles[x * N + y], sx = (t % 16) * T, sy = Math.floor(t / 16) * T;
  for (let py = 0; py < T; py += S) for (let px = 0; px < T; px += S) {
    const c = art.pixels[(sy + py) * art.width + sx + px], o = (((y * T + py) / S) * W + (x * T + px) / S) * 4;
    rgba.set([art.palette[c * 3], art.palette[c * 3 + 1], art.palette[c * 3 + 2], 255], o);
  }
}
// overlay blocked cells (bit 0x40000) in red tint
for (let cy = 0; cy < 256; cy++) for (let cx = 0; cx < 256; cx++) if (map.cells[cx * 256 + cy] & 0x40000) {
  const o = (Math.floor(cy * 20 / S) * W + Math.floor(cx * 20 / S)) * 4; rgba[o] = 255; rgba[o + 1] = 0; rgba[o + 2] = 0;
}
fs.writeFileSync(out, encodePng(W, W, rgba));
