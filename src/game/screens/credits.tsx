import { useEffect, useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import { ASSETS, type Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { ArtImage } from '../ui/art-image';
import { textStyle, Txt } from '../ui/text';

/**
 * Credits as the EXE runs them (menu item 5 in FUN_0041e610, state 1 drawn by FUN_00420230 -> FUN_0041b14a):
 * CREDITS.ART (0,0)-(640,480) is the background and the 194 credit lines (pointer table 0x46b978) scroll up over it
 * in the bitmap font stored under the picture (FUN_0041a7a0 mode 1: glyphs 1..29 at y 480, 30..81 at y 502, 22 px
 * high, widths at 0x46b918, space 10 px). Text starts at x 30, moves 1 px per 36 ms and is clipped to y 25..455;
 * the screen closes on a click, Space, Enter or Esc, or by itself once the last line is gone (line index 0xc3).
 */
const LINE_H = 22,
  CLIP_TOP = 0x19,
  CLIP_BOTTOM = 0x1c7,
  TEXT_X = 0x1e,
  TICK_MS = 36,
  END_LINE = 0xc3;
const WIDTHS = [
  255, 12, 10, 13, 14, 13, 9, 13, 14, 5, 5, 14, 9, 21, 12, 14, 14, 13, 13, 10,
  15, 12, 14, 17, 13, 12, 14, 12, 12, 14, 8, 8, 8, 8, 7, 7, 8, 9, 3, 4, 8, 6,
  13, 9, 8, 9, 9, 8, 7, 9, 8, 8, 11, 11, 8, 9, 8, 8, 8, 11, 5, 9, 9, 11, 9, 9,
  10, 9, 9, 3, 4, 5, 8, 3, 3, 3, 7, 3, 4, 6, 255, 10,
];
/** Glyph source rects, laid out like FUN_0041a7a0 mode 1. */
const GLYPHS: { x: number; y: number; w: number }[] = (() => {
  const g: { x: number; y: number; w: number }[] = [];
  let x = 0;
  for (let i = 1; i < 0x1e; i++) {
    g[i] = { x, y: 480, w: WIDTHS[i] };
    x += WIDTHS[i];
  }
  x = 0;
  for (let i = 0x1e; i < 0x4f; i++) {
    g[i] = { x, y: 480 + LINE_H, w: WIDTHS[i] };
    x += WIDTHS[i];
  }
  x += 8;
  for (let i = 0x4f; i < 0x52; i++) {
    g[i] = { x, y: 480 + LINE_H, w: WIDTHS[i] };
    x += WIDTHS[i];
  }
  return g;
})();
/** Character to glyph slot (FUN_0041a99c); anything else, the space included, becomes slot 0x51. */
const PUNCT: Record<string, number> = {
  '!': 0x45,
  '"': 0x4e,
  "'": 0x4d,
  '(': 0x46,
  ')': 0x47,
  '*': 0x50,
  '+': 0x4f,
  ',': 0x49,
  '-': 0x4c,
  '.': 0x4a,
  '/': 0x51,
  ':': 0x4b,
  '=': 0x48,
  Ä: 0x1c,
  Å: 0x1b,
  Ö: 0x1d,
  ä: 0x39,
  å: 0x38,
  ö: 0x3a,
};
export function glyphOf(ch: string): number {
  const c = ch.charCodeAt(0);
  if (c >= 65 && c <= 90) return c - 0x40;
  if (c >= 97 && c <= 122) return c - 0x43;
  if (c >= 48 && c <= 57) return c + 11;
  return PUNCT[ch] ?? 0x51;
}

export function Credits({
  art,
  gd,
  go,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // The latest `go`, so a re-render does not restart the scroll.
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  useEffect(() => {
    const go = (s: Screen) => goRef.current(s);
    const lines = gd.text.credits;
    const sheet = art.crop('credits', rect(0, 0, 640, 524));
    const ctx = ref.current!.getContext('2d')!;
    const start = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const scroll = Math.floor((now - start) / TICK_MS);
      const first = Math.floor(scroll / LINE_H);
      if (first >= END_LINE) {
        go('menu');
        return;
      }
      ctx.clearRect(0, 0, 640, 480);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, CLIP_TOP, 640, CLIP_BOTTOM - CLIP_TOP);
      ctx.clip();
      for (let i = first; i < Math.min(lines.length, first + 21); i++) {
        const y = TEXT_X + i * LINE_H - scroll;
        let x = TEXT_X;
        for (const ch of lines[i] ?? '') {
          const g = GLYPHS[glyphOf(ch)];
          if (g.w && ch !== ' ')
            ctx.drawImage(sheet, g.x, g.y, g.w, LINE_H, x, y, g.w, LINE_H); // the space slot holds marker stripes; it only advances
          x += 1 + g.w;
        }
      }
      ctx.restore();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const key = (e: KeyboardEvent) => {
      if ([' ', 'Enter', 'Escape'].includes(e.key)) go('menu');
    };
    addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('keydown', key);
    };
  }, [art, gd]);
  return (
    <div
      onClick={() => go('menu')}
      style={{ position: 'absolute', inset: 0, cursor: 'pointer' }}
      data-testid="credits"
    >
      <ArtImage art={art} sheet="credits" src={rect(0, 0, 640, 480)} />
      <canvas
        ref={ref}
        width={640}
        height={480}
        style={{ position: 'absolute', inset: 0, imageRendering: 'pixelated' }}
      />
    </div>
  );
}

const SEEN_KEY = 'drotr:intro-seen';
export const introSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
};

/** Cinematics the release may lack (the English CD has only the intro); cinema.json lists the converted ones. */
let available: Promise<string[]> | null = null;
export const cinematics = () =>
  (available ??= fetch(`${ASSETS}/cinema/cinema.json`)
    .then((r) => r.json() as Promise<string[]>)
    .catch(() => []));
export const cinemaFile = (name: string) =>
  name === 'intro' ? `${ASSETS}/intro.webm` : `${ASSETS}/cinema/${name}.webm`;

/**
 * Plays cinematics in order (FUN_00423460 / FUN_004236b0: Smacker files from CINEMA, converted to WebM), skipping any
 * this release lacks; Space, Enter, Esc or a click skips the current one (the EXE checks the same keys). With
 * `prompt`, the first one waits for a click, as browsers only allow sound after a user gesture.
 */
export function Cinema({
  art,
  names,
  onDone,
  prompt,
  testId = 'cinema',
}: {
  art: Art;
  names: string[];
  onDone: () => void;
  prompt?: boolean;
  testId?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [list, setList] = useState<string[] | null>(null);
  const [i, setI] = useState(0);
  const [started, setStarted] = useState(!prompt);
  const [failed, setFailed] = useState(false);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  useEffect(() => {
    cinematics().then((have) => {
      const l = names.filter((n) => n === 'intro' || have.includes(n));
      if (!l.length) doneRef.current();
      else setList(l);
    });
  }, [names.join()]); // eslint-disable-line react-hooks/exhaustive-deps -- the playlist is fixed per mount
  const next = () => {
    if (!list) return;
    if (i + 1 >= list.length) doneRef.current();
    else {
      setFailed(false);
      setI(i + 1);
    }
  };
  /** If the browser refuses sound, play muted; if it refuses the video altogether, say so rather than silently
   *  dropping back (which looked like the cinematic never started). */
  const play = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.volume = 1;
    v.play()
      .catch(() => {
        v.muted = true;
        return v.play();
      })
      .catch(() => setFailed(true));
  };
  useEffect(() => {
    if (started && list) play();
  }, [started, list, i]); // eslint-disable-line react-hooks/exhaustive-deps -- play on each new video
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (![' ', 'Enter', 'Escape'].includes(e.key)) return;
      e.preventDefault();
      if (!started && e.key !== 'Escape') setStarted(true);
      else next();
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });
  return (
    <div
      onClick={started ? next : () => setStarted(true)}
      style={{ position: 'absolute', inset: 0, background: '#000' }}
      data-testid={testId}
    >
      {list && (
        <video
          key={list[i]}
          ref={ref}
          src={cinemaFile(list[i])}
          preload="auto"
          onEnded={next}
          onError={next}
          playsInline
          style={{
            width: 640,
            height: 480,
            imageRendering: 'pixelated',
            display: started ? 'block' : 'none',
          }}
        />
      )}
      {!started && (
        <>
          <ArtImage art={art} sheet="menu" src={rect(0, 0, 640, 480)} />
          <div
            data-testid="intro-start"
            style={{
              position: 'absolute',
              left: 170,
              top: 196,
              width: 300,
              padding: '10px 0',
              background: '#000a',
              border: '1px solid #c8a050',
              textAlign: 'center',
              ...textStyle(),
            }}
          >
            Click to begin (with sound)
          </div>
          <Txt x={8} y={460} w={624} align="right">
            Esc skips the introduction
          </Txt>
        </>
      )}
      {started && failed && (
        <div
          style={{
            position: 'absolute',
            left: 170,
            top: 196,
            width: 300,
            padding: '10px 0',
            background: '#000a',
            border: '1px solid #c8a050',
            textAlign: 'center',
            ...textStyle(),
          }}
        >
          This video cannot play in this browser
        </div>
      )}
      {started && (
        <Txt x={8} y={460} w={624} align="right">
          Click or press Esc to skip
        </Txt>
      )}
    </div>
  );
}

/**
 * Intro (CINEMA/INTRO.CIN). At start-up the EXE plays the logo film first (FUN_0041e350, index 6, once per launch)
 * and then the intro; here that happens the first time the game is opened. "Introduction" in the menu plays the intro.
 */
export function Intro({
  art,
  go,
  startup,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  startup?: boolean;
}) {
  const done = () => {
    try {
      localStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* storage unavailable: intro shows again next time */
    }
    go('menu');
  };
  return (
    <Cinema
      art={art}
      names={startup ? ['logo', 'intro'] : ['intro']}
      onDone={done}
      prompt={startup}
      testId="intro"
    />
  );
}
