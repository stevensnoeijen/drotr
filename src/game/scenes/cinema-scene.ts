import { Container, Graphics } from 'pixi.js';

import { rect } from '~/engine/assets/art-library';
import { Scene } from '~/engine/ui/scene';
import { VideoPlayer } from '~/engine/ui/video-player';

import { ASSETS, type Art } from '../data/assets';
import { gameText, image, isSkipKey, SCREEN } from './kit';

const SEEN_KEY = 'drotr:intro-seen';

/** Whether the intro has been seen (it plays by itself only the first time). */
export const introSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
};

/** Remembers that the intro has been seen. */
export const markIntroSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Storage unavailable: the intro shows again next time.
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

/** The films of `names` this release has (the intro always). */
export const playable = (names: readonly string[], have: readonly string[]) =>
  names.filter((n) => n === 'intro' || have.includes(n));

/** A framed message box in the middle of the screen, as the prompts use. */
function messageBox(text: string): Container {
  const c = new Container();
  // 300 wide with 10 px above and below the 15 px line, inside a 1 px border.
  const t = gameText(text, 1, 11, { width: 300, align: 'center' });
  c.addChild(
    new Graphics()
      .rect(0.5, 0.5, 301, 36)
      .fill({ color: 0x000000, alpha: 0xaa / 255 })
      .stroke({ width: 1, color: 0xc8a050 }),
    t
  );
  c.position.set(170, 196);
  return c;
}

export interface CinemaOptions {
  art: Art;
  names: readonly string[];
  onDone: () => void;
  /** Wait for a click before the first film, as browsers only allow sound after a user gesture. */
  prompt?: boolean;
  /** Scene name (for dev hooks). */
  name?: string;
}

/**
 * Plays cinematics in order (FUN_00423460 / FUN_004236b0: Smacker files from
 * CINEMA, converted to WebM), skipping any this release lacks; Space, Enter,
 * Esc or a click skips the current one (the EXE checks the same keys). With
 * `prompt`, the first one waits for a click.
 */
export function cinemaScene(o: CinemaOptions): Scene {
  const scene = new Scene(o.name ?? 'cinema');
  const v = scene.view;
  v.addChild(new Graphics().rect(0, 0, SCREEN.width, SCREEN.height).fill(0));
  let blocked: Container | null = null;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    o.onDone();
  };
  const player = new VideoPlayer({
    width: SCREEN.width,
    height: SCREEN.height,
    onDone: finish,
    onBlocked: () => {
      // Say so rather than silently dropping back, which looks like the film never started.
      blocked ??= v.addChild(
        messageBox('This video cannot play in this browser')
      );
    },
    onVideo: () => {
      blocked?.destroy({ children: true });
      blocked = null;
    },
  });
  v.addChild(player);

  const prompt = new Container();
  if (o.prompt) {
    prompt.addChild(
      image(o.art, rect(0, 0, 640, 480)),
      messageBox('Click to begin (with sound)'),
      gameText('Esc skips the introduction', 8, 460, {
        width: 624,
        align: 'right',
      })
    );
    v.addChild(prompt);
  }
  const skipNote = gameText('Click or press Esc to skip', 8, 460, {
    width: 624,
    align: 'right',
  });
  v.addChild(skipNote);

  const start = () => {
    player.start();
    prompt.visible = false;
    skipNote.visible = true;
  };
  if (o.prompt) skipNote.visible = false;
  else start();

  let loaded = false;
  void cinematics().then((have) => {
    if (scene.destroyed) return;
    loaded = true;
    player.load(playable(o.names, have).map(cinemaFile));
  });
  // Before the list is known there is nothing to skip.
  const skip = () => loaded && player.skip();

  v.eventMode = 'static';
  v.on('pointertap', () => (player.started ? skip() : start()));
  scene.onKey((e) => {
    if (!isSkipKey(e.key)) return false;
    if (!player.started && e.key !== 'Escape') start();
    else skip();
    return true;
  });
  scene.action('start', start);
  scene.action('skip', skip);
  return scene;
}

/**
 * Intro (CINEMA/INTRO.CIN). At start-up the EXE plays the logo film first
 * (FUN_0041e350, index 6, once per launch) and then the intro; here that
 * happens the first time the game is opened. "Introduction" in the menu
 * plays the intro.
 */
export function introScene(o: {
  art: Art;
  startup?: boolean;
  onDone: () => void;
}): Scene {
  return cinemaScene({
    art: o.art,
    names: o.startup ? ['logo', 'intro'] : ['intro'],
    prompt: o.startup,
    name: 'intro',
    onDone: () => {
      markIntroSeen();
      o.onDone();
    },
  });
}
