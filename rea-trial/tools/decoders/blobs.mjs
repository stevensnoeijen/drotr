// Bounding boxes of non-colour-key regions in an ART file sub-area (to locate sprites).
import fs from 'node:fs'; import { decodePcx, colourKeyIndex } from './formats.mjs';
const [, , file, x0, y0, x1, y1] = process.argv.map((v, i) => (i > 2 ? +v : v));
const img = decodePcx(fs.readFileSync(file)); const W = img.width, KEY = colourKeyIndex(img.palette);
const seen = new Uint8Array(W * img.height); const out = [];
for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
  const i = y * W + x; if (seen[i] || img.pixels[i] === KEY) continue;
  let bx0 = x, by0 = y, bx1 = x, by1 = y, n = 0; const st = [i]; seen[i] = 1;
  while (st.length) { const j = st.pop(); const jx = j % W, jy = (j / W) | 0; n++;
    bx0 = Math.min(bx0, jx); bx1 = Math.max(bx1, jx); by0 = Math.min(by0, jy); by1 = Math.max(by1, jy);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = jx + dx, ny = jy + dy;
      if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue; const k = ny * W + nx;
      if (!seen[k] && img.pixels[k] !== KEY) { seen[k] = 1; st.push(k); } } }
  if (n > 200) out.push([bx0, by0, bx1 + 1, by1 + 1, n]);
}
console.log(JSON.stringify(out));
