import fs from 'node:fs'; import { decodePcx, encodePng } from './formats.mjs';
const art = decodePcx(fs.readFileSync('/home/steven/drotr/.cd/ART/BATTLE.ART')); const b = fs.readFileSync('/home/steven/drotr/.cd/COUNTIES/BUILDING.MAP');
const S = 4, T = 40, N = 128, W = N * T / S; const rgba = new Uint8Array(W * 3 * W * 4); const OW = W * 3;
for (let v = 0; v < 3; v++) for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
  const t = b.readUInt32LE((v * N * N + x * N + y) * 4), sx = (t % 16) * T, sy = Math.floor(t / 16) * T;
  for (let py = 0; py < T; py += S) for (let px = 0; px < T; px += S) { const c = art.pixels[(sy + py) * 640 + sx + px];
    rgba.set([art.palette[c * 3], art.palette[c * 3 + 1], art.palette[c * 3 + 2], 255], (((y * T + py) / S) * OW + v * W + (x * T + px) / S) * 4); } }
fs.writeFileSync(process.argv[2], encodePng(OW, W, rgba));
