import fs from 'node:fs'; import { decodePcx, encodePng } from './formats.mjs';
const [, , county, mapName, out, variant = '1'] = process.argv;
const art = decodePcx(fs.readFileSync('/home/steven/drotr/.cd/ART/BATTLE.ART'));
const map = fs.readFileSync(`/home/steven/drotr/.cd/COUNTIES/${mapName}.MAP`); const bm = fs.readFileSync('/home/steven/drotr/.cd/COUNTIES/BUILDING.MAP');
const bl = JSON.parse(fs.readFileSync('/home/steven/drotr/rea-trial/work/buildings.json')).filter((b) => b.county === +county);
const N = 128, tiles = []; for (let i = 0; i < N * N; i++) tiles.push(map.readUInt32LE(i * 4));
const V = +variant, bt = (x, y) => bm.readUInt32LE((V * N * N + x * N + y) * 4), bg = bt(127, 127);
for (const b of bl) for (let i = 0; i <= b.w - b.srcX; i++) for (let j = 0; j <= b.h - b.srcY; j++) { const t = bt(b.srcX + i, b.srcY + j); if (t !== bg) tiles[(b.x + i) * N + b.y + j] = t; }
const S = 5, T = 40, W = N * T / S, rgba = new Uint8Array(W * W * 4);
for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) { const t = tiles[x * N + y], sx = (t % 16) * T, sy = Math.floor(t / 16) * T;
  for (let py = 0; py < T; py += S) for (let px = 0; px < T; px += S) { const c = art.pixels[(sy + py) * 640 + sx + px]; rgba.set([art.palette[c * 3], art.palette[c * 3 + 1], art.palette[c * 3 + 2], 255], (((y * T + py) / S) * W + (x * T + px) / S) * 4); } }
const cellOff = 0x30000 + V * 0x40000, bc = (cx, cy) => bm.readUInt32LE(cellOff + (cx * 256 + cy) * 4);
for (const b of bl) for (let i = 0; i <= b.w - b.srcX; i++) for (let j = 0; j <= b.h - b.srcY; j++) for (let d = 0; d < 4; d++) {
  const f = bc(2 * (b.srcX + i) + (d & 1), 2 * (b.srcY + j) + (d >> 1)); if (!(f & 0x40000)) continue;
  const X = (2 * (b.x + i) + (d & 1)) * 20 / S, Y = (2 * (b.y + j) + (d >> 1)) * 20 / S; rgba.set([255, 0, 0, 255], (Math.floor(Y + 2) * W + Math.floor(X + 2)) * 4); }
fs.writeFileSync(out, encodePng(W, W, rgba)); console.log(bl.length, 'bg', bg);
