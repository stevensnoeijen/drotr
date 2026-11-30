// Decoders for Dracula (1997) data files. Formats recovered from DRACULA.EXE via REA/Ghidra;
// see rea-trial/work/FORMATS.md for the evidence (function addresses).
import zlib from 'node:zlib';

/** .ART = ZSoft PCX v5, 8bpp, RLE, 256-colour VGA palette trailer (checked by FUN_0041e250). */
export function decodePcx(buf) {
  if (buf[0] !== 0x0a || buf[1] !== 5 || buf[2] !== 1 || buf[3] !== 8) throw new Error('not PCX 8bpp');
  const r16 = (o) => buf.readInt16LE(o);
  const w = r16(8) - r16(4) + 1, h = r16(10) - r16(6) + 1;
  const bpl = buf.readUInt16LE(0x42), planes = buf[0x41];
  if (planes !== 1) throw new Error('planes ' + planes);
  const pix = new Uint8Array(w * h);
  let p = 128;
  const row = new Uint8Array(bpl);
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < bpl) {
      let b = buf[p++], n = 1;
      if ((b & 0xc0) === 0xc0) { n = b & 0x3f; b = buf[p++]; }
      while (n-- && x < bpl) row[x++] = b;
    }
    pix.set(row.subarray(0, w), y * w);
  }
  const palOff = buf.length - 769;
  if (buf[palOff] !== 0x0c) throw new Error('no VGA palette');
  const palette = new Uint8Array(buf.subarray(palOff + 1, palOff + 769));
  return { width: w, height: h, pixels: pix, palette, dataEnd: p };
}

/** .MAP (327,680 B): 128x128 u32 tile grid (column-major, [x*128+y]) then 256x256 u32 cell grid (column-major [x*256+y]).
 *  Loaded by FUN_0044a1e0 (two ReadFile: 0x10000 then 0x40000). */
export function decodeMap(buf) {
  const tiles = new Uint32Array(128 * 128);
  for (let i = 0; i < tiles.length; i++) tiles[i] = buf.readUInt32LE(i * 4);
  const cells = new Uint32Array(256 * 256);
  for (let i = 0; i < cells.length; i++) cells[i] = buf.readUInt32LE(0x10000 + i * 4);
  return { tiles, cells };
}

const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** RGBA -> PNG buffer. */
export function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
export function indexedToRgba(img, transparentIndex = -1) {
  const out = new Uint8Array(img.width * img.height * 4);
  for (let i = 0; i < img.pixels.length; i++) {
    const c = img.pixels[i];
    out.set([img.palette[c * 3], img.palette[c * 3 + 1], img.palette[c * 3 + 2], c === transparentIndex ? 0 : 255], i * 4);
  }
  return out;
}

/** Palette index of the cyan sprite colour key (~RGB 0,252,192); differs per .ART file. -1 if absent. */
export function colourKeyIndex(palette) {
  for (let k = 0; k < 256; k++) if (palette[k * 3] < 8 && palette[k * 3 + 1] > 240 && Math.abs(palette[k * 3 + 2] - 192) < 6) return k;
  return -1;
}
