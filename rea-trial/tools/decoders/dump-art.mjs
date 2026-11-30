import fs from 'node:fs'; import path from 'node:path';
import { decodePcx, encodePng, indexedToRgba } from './formats.mjs';
const [, , dir, out] = process.argv;
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.ART'))) {
  const img = decodePcx(fs.readFileSync(path.join(dir, f)));
  console.log(f, img.width, img.height, 'trailing', fs.statSync(path.join(dir, f)).size - 769 - img.dataEnd);
  fs.writeFileSync(path.join(out, f + '.png'), encodePng(img.width, img.height, indexedToRgba(img)));
}
