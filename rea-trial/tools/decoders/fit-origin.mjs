import fs from 'node:fs'; import { decodePcx, colourKeyIndex } from './formats.mjs';
const img = decodePcx(fs.readFileSync('/home/steven/drotr/.cd/ART/COUNCIL.ART')); const key = colourKeyIndex(img.palette);
const gd = JSON.parse(fs.readFileSync(process.argv[2])); const W = 400, H = 260, owner = new Int8Array(W * H).fill(-1);
for (const c of gd.counties) { const p = c.piece; for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (img.pixels[(p.y + y) * 640 + x] !== key) owner[(p.dy + y) * W + p.dx + x] = c.id; }
const near = (x, y, id, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H && owner[Y * W + X] === id) return true; } return false; };
let best = [];
for (let ox = 150; ox < 330; ox++) for (let oy = -40; oy < 120; oy++) {
  let s = 0; for (const a of gd.arrows) { const x = a.x - ox, y = a.y - oy; if (near(x, y, a.from, 14) && near(x, y, a.to, 14)) s++; }
  best.push([s, ox, oy]);
}
best.sort((a, b) => b[0] - a[0]); console.log(best.slice(0, 5), gd.arrows.length);
