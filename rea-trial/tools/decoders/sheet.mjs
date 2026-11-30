// Verify unit sprite tables: crop each (type,state,team0) block = frames x 8 directions.
import fs from 'node:fs'; import { decodePcx, encodePng } from './formats.mjs';
const art = decodePcx(fs.readFileSync(process.argv[2])); const types = JSON.parse(fs.readFileSync(process.argv[3]));
const key = art.pixels[4160 * art.width]; console.log('colorkey index', key, [...art.palette.slice(key * 3, key * 3 + 3)]);
const W = 640, rows = []; let H = 0;
for (const t of types.filter((t) => t.type <= 7)) for (const s of t.states) { const [bx, by] = s.base[0]; if (!s.frames) continue; rows.push({ bx, by, w: Math.min(s.frames * t.size, 640), h: 8 * t.size, y: H }); H += 8 * t.size + 4; }
const out = new Uint8Array(W * H * 4);
for (const r of rows) for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
  const sy = r.by + y, sx = r.bx + x; if (sy >= art.height || sx >= 640) continue;
  const c = art.pixels[sy * 640 + sx], o = ((r.y + y) * W + x) * 4; out.set([art.palette[c * 3], art.palette[c * 3 + 1], art.palette[c * 3 + 2], 255], o);
}
fs.writeFileSync(process.argv[4], encodePng(W, H, out));
