import fs from 'node:fs'; import { decodePcx, colourKeyIndex, encodePng } from './formats.mjs';
const img = decodePcx(fs.readFileSync('/home/steven/drotr/.cd/ART/COUNCIL.ART')); const key = colourKeyIndex(img.palette);
const gd = JSON.parse(fs.readFileSync(process.argv[2])); const W = 360, H = 220, out = new Uint8Array(W * H * 4).fill(40);
for (const c of gd.counties) { const p = c.piece; const vx = +(process.argv[4] || 0) * 0x89;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const s = img.pixels[(p.y + y) * 640 + x + vx]; if (s === key) continue;
    out.set([img.palette[s * 3], img.palette[s * 3 + 1], img.palette[s * 3 + 2], 255], ((p.dy + y) * W + p.dx + x) * 4); } }
fs.writeFileSync(process.argv[3], encodePng(W, H, out));
