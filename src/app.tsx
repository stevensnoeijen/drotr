import { useEffect, useRef, useState } from 'react';

import type { UiStage } from '~/engine/ui/stage';

import { audio, battleTrack, COUNCIL_TRACKS, SFX } from './game/audio/sounds';
import { hasAnySave, readSave, writeSave } from './game/campaign/save';
import {
  cinematicsFor,
  inBattle,
  newGame,
  type GameState,
} from './game/campaign/state';
import { ASSETS, loadArt, type Art } from './game/data/assets';
import type { GameData } from './game/data/gamedata';
import { BattleScreen } from './game/screens/battle-screen';
import { Council } from './game/screens/council';
import { cinemaScene, introScene, introSeen } from './game/scenes/cinema-scene';
import { creditsScene } from './game/scenes/credits-scene';
import { setDevScreen } from './game/scenes/dev-hook';
import { loadSaveScene } from './game/scenes/load-save-scene';
import { mainMenuScene } from './game/scenes/main-menu-scene';
import { optionsScene } from './game/scenes/options-scene';
import { GameMenu } from './game/screens/game-menu';
import type { Screen } from './game/screens/screen';
import { cursorCss } from './game/ui/cursor';
import { FONT } from './game/ui/fonts';
import { cssFilter, loadSettings } from './game/ui/settings';
import { StageView } from './game/ui/stage-view';

/** Screens drawn as Pixi scenes on the app's UI stage. */
const STAGE_SCREENS: readonly Screen[] = [
  'menu',
  'load',
  'save',
  'options',
  'credits',
  'intro',
];

/** `?screen=<name>` opens a screen directly (handy while developing). */
const screenParam = () =>
  new URLSearchParams(location.search).get('screen') as Screen | null;

/**
 * Loads the decoded art, game data and fonts. The art and data come from
 * `npm run assets`; the decorative "Remake" font is optional.
 */
async function loadAssets(): Promise<{ art: Art; gd: GameData }> {
  const antqua = new FontFace('Antqua', `url(${ASSETS}/antqua.ttf)`);
  const uncial = new FontFace(
    'Uncial',
    `url(${import.meta.env.BASE_URL}fonts/uncial-antiqua.woff2)`
  );
  const [art, gd] = await Promise.all([
    loadArt(),
    fetch(`${ASSETS}/gamedata.json`).then((r) => r.json() as Promise<GameData>),
    antqua.load().then((f) => document.fonts.add(f)),
    uncial
      .load()
      .then((f) => document.fonts.add(f))
      .catch(() => undefined),
  ]);
  return { art, gd };
}

/**
 * The app shell: loads the assets and switches between the screens. The menu
 * side (main menu, options, load/save, credits, cinematics) runs as Pixi
 * scenes on one UI stage, the original 640x480 layout scaled up to the
 * window; the council is the same 640x480 layout in the page, and the battle
 * fills the window. The UI stage stays mounted throughout and is only shown
 * while one of its scenes is up (a cinematic also plays over the council).
 */
export function App() {
  const [assets, setAssets] = useState<{ art: Art; gd: GameData } | null>(null);
  const [error, setError] = useState<string>();
  const [screen, setScreen] = useState<Screen>(
    () => screenParam() || (introSeen() ? 'menu' : 'intro')
  );
  const [game, setGame] = useState<GameState | null>(
    () => readSave('auto')?.state ?? null
  );
  const [settings, setSettings] = useState(loadSettings);
  const [cinema, setCinema] = useState<string[] | null>(null);
  const [startup] = useState(() => !introSeen() && !screenParam());
  const [scale, setScale] = useState(1);
  const [menu, setMenu] = useState(false);
  const [stage, setStage] = useState<UiStage | null>(null);
  /** Switching screens closes the in-game menu. */
  const go = (s: Screen) => {
    setMenu(false);
    setScreen(s);
  };

  useEffect(() => audio.setVolumes(settings[0], settings[1]), [settings]);
  // Music per screen, as the EXE's MCI calls (see sounds.ts); the intro video
  // brings its own soundtrack.
  const battleCounty = game?.battles[0]?.county;
  useEffect(() => {
    if (screen === 'intro') audio.stopMusic();
    else if (screen === 'credits') audio.playMusic([7]);
    else if (screen === 'council') audio.playMusic(COUNCIL_TRACKS);
    else if (screen === 'battle' && battleCounty !== undefined) {
      audio.playMusic([battleTrack(battleCounty)]);
    } else audio.playMusic([2]);
  }, [screen, battleCounty]);
  useEffect(() => {
    if (menu) audio.play(SFX.menuBack);
  }, [menu]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && screen === 'council' && !cinema) {
        setMenu((m) => !m);
      }
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [screen, cinema]);
  useEffect(() => setDevScreen(screen), [screen]);

  useEffect(() => {
    loadAssets()
      .then(setAssets)
      .catch((e: unknown) => setError(String(e)));
  }, []);
  useEffect(() => {
    const fit = () =>
      setScale(Math.max(1, Math.min(innerWidth / 640, innerHeight / 480)));
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);

  const update = (s: GameState) => {
    if (game) {
      const films = cinematicsFor(game, s);
      if (films.length) setCinema(films);
    }
    setGame(s);
    writeSave('auto', `Week ${s.week}, ${s.year}`, s);
  };

  // The scenes call back long after they are built: give them the latest state.
  const latest = useRef({ game, settings, update, go });
  useEffect(() => {
    latest.current = { game, settings, update, go };
  });
  useEffect(() => stage?.setFilter(cssFilter(settings)), [stage, settings]);

  /** The scene on the UI stage: a cinematic over anything but a battle, else the menu-side screen. */
  const scene =
    cinema && screen !== 'battle'
      ? 'cinema'
      : STAGE_SCREENS.includes(screen)
        ? screen
        : null;
  const films = cinema?.join();
  useEffect(() => {
    if (!stage || !assets) return;
    if (!scene) {
      stage.scenes.show(null, { fade: false });
      stage.setVisible(false);
      return;
    }
    const { art, gd } = assets;
    const l = () => latest.current;
    const back = () => l().go('menu');
    const onLoad = (s: GameState) => {
      l().update(s);
      l().go(inBattle(s) ? 'battle' : 'council');
    };
    stage.setVisible(true);
    switch (scene) {
      case 'cinema':
        return stage.scenes.show(
          cinemaScene({
            art,
            names: films?.split(',') ?? [],
            onDone: () => setCinema(null),
          })
        );
      case 'menu':
        return stage.scenes.show(
          mainMenuScene({
            art,
            gd,
            hasGame: !!l().game,
            canLoad: hasAnySave(),
            go: (s) => l().go(s),
            onNew: () => {
              l().update(newGame(gd));
              l().go('battle');
            },
            onContinue: () => {
              const g = l().game;
              l().go(g && inBattle(g) ? 'battle' : 'council');
            },
            onExit: () => {
              if (confirm('Leave Dracula?')) location.assign('about:blank');
            },
          })
        );
      case 'load':
      case 'save':
        return stage.scenes.show(
          loadSaveScene({
            art,
            mode: scene,
            game: l().game,
            onLoad,
            onClose: back,
          })
        );
      case 'options':
        return stage.scenes.show(
          optionsScene({
            art,
            settings: l().settings,
            onChange: setSettings,
            onClose: back,
          })
        );
      case 'credits':
        return stage.scenes.show(creditsScene({ art, gd, onClose: back }));
      case 'intro':
        return stage.scenes.show(introScene({ art, startup, onDone: back }));
    }
  }, [stage, assets, scene, films, startup]);

  if (error) {
    return (
      <div style={{ color: '#f88', padding: 20 }}>
        Failed to load the game assets ({error}). Run{' '}
        <code>npm run assets</code> first: it decodes them from the original CD
        (see docs/ASSETS.md).
      </div>
    );
  }
  if (!assets) {
    return (
      <div style={{ color: '#ccc', padding: 20, fontFamily: FONT }}>
        Loading…
      </div>
    );
  }
  const { art, gd } = assets;
  const common = { art, gd, go };
  const battle = screen === 'battle' && game?.battles[0] && !game.outcome;
  const council = (screen === 'council' || screen === 'battle') && game;
  return (
    <>
      {battle ? (
        <BattleScreen
          {...common}
          game={game}
          settings={settings}
          onSettings={setSettings}
          onGame={update}
        />
      ) : (
        <div
          className="game-screen"
          style={{
            width: '100vw',
            height: '100vh',
            display: 'grid',
            placeItems: 'center',
            background: '#000',
            cursor: cursorCss(art, 'council', scale),
          }}
        >
          <style>
            {
              '.game-screen *:not([data-own-cursor]) { cursor: inherit !important; }'
            }
          </style>
          {council && (
            <div
              style={{
                width: 640,
                height: 480,
                position: 'relative',
                transform: `scale(${scale})`,
                filter: cssFilter(settings),
                overflow: 'hidden',
                userSelect: 'none',
              }}
            >
              <Council
                {...common}
                game={game}
                onGame={update}
                paused={menu || !!cinema || screen !== 'council'}
              />
              {menu && screen === 'council' && (
                <GameMenu
                  {...common}
                  game={game}
                  settings={settings}
                  onSettings={setSettings}
                  onLoad={(s) => {
                    update(s);
                    setMenu(false);
                    if (inBattle(s)) go('battle');
                  }}
                  onClose={() => setMenu(false)}
                />
              )}
            </div>
          )}
        </div>
      )}
      <StageView
        fit="window"
        cursor={(s) => cursorCss(art, 'menu', s)}
        onStage={setStage}
        style={{
          position: 'fixed',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%, -50%)',
          userSelect: 'none',
        }}
      />
    </>
  );
}
