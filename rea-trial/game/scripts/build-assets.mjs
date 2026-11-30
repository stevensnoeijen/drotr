// Converts original CD data into browser assets using the REA-derived decoders (see rea-trial/work/FORMATS.md).
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { decodePcx, encodePng, colourKeyIndex } from '../../tools/decoders/formats.mjs';
const cd = process.argv[2]; const out = path.resolve('public/assets'); fs.mkdirSync(path.join(out, 'maps'), { recursive: true });
const PAGE = 4096; const meta = {};
for (const f of fs.readdirSync(path.join(cd, 'ART')).filter((f) => f.endsWith('.ART'))) {
  const art = decodePcx(fs.readFileSync(path.join(cd, 'ART', f))); const key = colourKeyIndex(art.palette);
  const rgba = new Uint8Array(art.width * art.height * 4);
  for (let i = 0; i < art.pixels.length; i++) { const c = art.pixels[i]; rgba.set([art.palette[c * 3], art.palette[c * 3 + 1], art.palette[c * 3 + 2], c === key ? 0 : 255], i * 4); }
  const name = f.replace('.ART', '').toLowerCase(); const pages = [];
  for (let y = 0, p = 0; y < art.height; y += PAGE, p++) {
    const h = Math.min(PAGE, art.height - y); const file = `${name}-${p}.png`;
    fs.writeFileSync(path.join(out, file), encodePng(art.width, h, rgba.subarray(y * art.width * 4, (y + h) * art.width * 4))); pages.push({ name: file, y, height: h });
  }
  meta[name] = { width: art.width, height: art.height, key, pages };
}
for (const f of fs.readdirSync(path.join(cd, 'COUNTIES'))) if (f.endsWith('.MAP')) fs.copyFileSync(path.join(cd, 'COUNTIES', f), path.join(out, 'maps', f.toLowerCase()));
fs.copyFileSync(path.join(cd, 'ART/ANTQUA.TTF'), path.join(out, 'antqua.ttf'));
fs.copyFileSync(path.resolve('../work/unit-sprites.json'), path.join(out, 'unit-sprites.json'));
fs.writeFileSync(path.join(out, 'art.json'), JSON.stringify(meta, null, 1));
// Intro cinematic: CINEMA/INTRO.CIN is Smacker v2 (640x240, line-doubled, 14 fps, 22 kHz mono). Played by the EXE at
// startup (FUN_00415c80 -> FUN_004238a0 -> FUN_00423460 'Cinema\\Intro.cin'). Converted once with a local static ffmpeg.
const ffmpeg = path.resolve('../tools/ffmpeg/ffmpeg');
if (fs.existsSync(ffmpeg) && !fs.existsSync(path.join(out, 'intro.webm'))) {
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', path.join(cd, 'CINEMA/INTRO.CIN'), '-vf', 'scale=640:480:flags=neighbor', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '30', '-b:v', '0', '-c:a', 'libopus', '-b:a', '64k', path.join(out, 'intro.webm')], { stdio: 'inherit' });
} else if (!fs.existsSync(ffmpeg)) console.warn('tools/ffmpeg not found: skipping intro video');
// The other cinematics (FUN_00423460 index: 1 Strong, 2 Tower, 3 Flag, 4 Hang, 5 End, 6 Logo) are not on every release;
// they are taken from CINEMA_DIR (e.g. the Dutch CD's Cinema folder) or the CD's own CINEMA folder when present.
const cinemaOut = path.join(out, 'cinema'); fs.mkdirSync(cinemaOut, { recursive: true });
const cinemaDirs = [process.env.CINEMA_DIR, path.join(cd, 'CINEMA')].filter((d) => d && fs.existsSync(d));
for (const name of ['Strong', 'Tower', 'Flag', 'Hang', 'End', 'Logo']) {
  const target = path.join(cinemaOut, `${name.toLowerCase()}.webm`); if (fs.existsSync(target) || !fs.existsSync(ffmpeg)) continue;
  const dir = cinemaDirs.find((d) => fs.readdirSync(d).some((f) => f.toLowerCase() === `${name.toLowerCase()}.cin`)); if (!dir) continue;
  const src = path.join(dir, fs.readdirSync(dir).find((f) => f.toLowerCase() === `${name.toLowerCase()}.cin`));
  execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', src, '-vf', 'scale=640:480:flags=neighbor', '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-crf', '30', '-b:v', '0', '-c:a', 'libopus', '-b:a', '64k', target], { stdio: 'inherit' });
}
fs.writeFileSync(path.join(cinemaOut, 'cinema.json'), JSON.stringify(fs.readdirSync(cinemaOut).filter((f) => f.endsWith('.webm')).map((f) => f.replace('.webm', ''))));
// Sound effects: AUDIO/*/NN.WG are plain RIFF WAV (16-bit mono 22/16 kHz). Sound ids = load order in FUN_00424400.
for (const dir of ['BATTLE', 'COUNCIL', 'EXTRAS']) {
  const src = path.join(cd, 'AUDIO', dir); const dst = path.join(out, 'audio', dir.toLowerCase()); fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.WG'))) fs.copyFileSync(path.join(src, f), path.join(dst, f.replace('.WG', '.wav').toLowerCase()));
}
fs.copyFileSync(path.resolve('../work/sound-ids.json'), path.join(out, 'sound-ids.json'));
// Music was CD audio (MCI "play cdaudio from N to N+1", tracks 2..8) and is not part of the data files. If ripped tracks
// are provided as <MUSIC_DIR>/track02..track08 (.wav/.flac/.mp3/.ogg), they are converted to Ogg Vorbis here.
const musicDir = process.env.MUSIC_DIR; const musicOut = path.join(out, 'music'); fs.mkdirSync(musicOut, { recursive: true }); const tracks = [];
for (let t = 2; t <= 8; t++) {
  const name = `track${String(t).padStart(2, '0')}`; const target = path.join(musicOut, `${name}.ogg`);
  const src = musicDir && fs.existsSync(musicDir) ? fs.readdirSync(musicDir).find((f) => f.toLowerCase().startsWith(name)) : undefined;
  if (src && !fs.existsSync(target)) execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', path.join(musicDir, src), '-c:a', 'libvorbis', '-q:a', '5', target], { stdio: 'inherit' });
  if (fs.existsSync(target)) tracks.push(t);
}
fs.writeFileSync(path.join(musicOut, 'tracks.json'), JSON.stringify(tracks));
if (!tracks.length) console.warn('No CD music tracks found (set MUSIC_DIR to ripped track02..track08 files); the game runs without music.');
execFileSync('python3', ['-I', path.resolve('../tools/decoders/extract-gamedata.py'), path.join(out, 'gamedata.json')], { stdio: 'inherit' });
for (const old of ['atlas.json', 'battle-0.png', 'battle-1.png', 'battle-2.png'].filter((x) => !meta.battle || x === 'atlas.json')) fs.rmSync(path.join(out, old), { force: true });
console.log(Object.keys(meta));
