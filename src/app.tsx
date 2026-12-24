import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import { audio, councilVisits, musicFor, SFX } from './game/audio/sounds';
import {
  canSaveGame,
  freeAutosaveSlot,
  readAutosave,
  writeAutosave,
} from './game/campaign/save';
import {
  battleFilm,
  cinematicsFor,
  inBattle,
  newGame,
  type GameState,
} from './game/campaign/state';
import {
  assetUrl,
  loadArt,
  loadAssetManifest,
  assetLanguage,
  setAssetLanguage,
  type Art,
} from './game/data/assets';
import type { GameData } from './game/data/gamedata';
import { loadMenuLayout } from './game/data/menu-layout';
import { i18n, initialLanguage, setLanguage } from './game/i18n';
import { BattleScreen } from './game/screens/battle-screen';
import { Council } from './game/screens/council';
import { Cinema, Credits, Intro, introSeen } from './game/screens/credits';
import { LoadSave } from './game/screens/load-save';
import { MainMenu } from './game/screens/main-menu';
import type { TestScenario } from './game/scenarios/test-scenarios';
import { Options } from './game/screens/options';
import type { Screen } from './game/screens/screen';
import { AutosaveIndicator } from './game/ui/autosave-indicator';
import {
  EnhancedGraphicsContext,
  TextResolutionContext,
} from './game/ui/enhanced-graphics';
import { cursorCss } from './game/ui/cursor';
import { cssFilter, loadSettings } from './game/ui/settings';
import { RotateCard } from './game/screens/rotate-card';
import { FullscreenButton } from './game/ui/fullscreen-button';
import {
  needsRotate,
  screenScale,
  stageStyle,
  useWindowSize,
} from './game/screens/screen-scale';
import { FONT } from './game/ui/text';
import { TouchHover } from './game/ui/touch-hover';
import { TouchMenuButton, useTouched } from './game/ui/touch-menu-button';

/** The test battle screen, in the bundle only where the test scenarios are on. */
const TestBattleScreen =
  import.meta.env.VITE_TEST_SCENARIOS === 'true'
    ? lazy(() =>
        import('./game/screens/test-battle-screen').then((m) => ({
          default: m.TestBattleScreen,
        }))
      )
    : null;

/** `?screen=<name>` opens a screen directly (handy while developing). */
const screenParam = () =>
  new URLSearchParams(location.search).get('screen') as Screen | null;

/**
 * Loads the decoded art, game data, fonts and the text in the chosen
 * language (`?lang=`, else the player's last pick). The art and data come
 * from `npm run assets`; the decorative "Remake" font is optional.
 */
async function loadAssets(): Promise<{ art: Art; gd: GameData }> {
  // The language picks which copy of the localized art and voices loads.
  const lang = initialLanguage();
  setAssetLanguage(lang);
  await Promise.all([loadAssetManifest(), setLanguage(lang)]);
  const antqua = new FontFace('Antqua', `url(${assetUrl('antqua.ttf')})`);
  const uncial = new FontFace(
    'Uncial',
    `url(${import.meta.env.BASE_URL}fonts/uncial-antiqua.woff2)`
  );
  const [art, , gd] = await Promise.all([
    loadArt(),
    // MENU.ART's layout goes with the art: each edition has its own.
    loadMenuLayout(),
    fetch(assetUrl('gamedata.json')).then((r) => r.json() as Promise<GameData>),
    antqua.load().then((f) => document.fonts.add(f)),
    uncial
      .load()
      .then((f) => document.fonts.add(f))
      .catch(() => undefined),
  ]);
  return { art, gd };
}

/**
 * The app shell: loads the assets and switches between the screens. Every
 * screen but the battle is the original 640x480 layout scaled up to the
 * window; the battle canvas fills the window.
 */
export function App() {
  const [assets, setAssets] = useState<{ art: Art; gd: GameData } | null>(null);
  const [error, setError] = useState<string>();
  const [screen, setScreen] = useState<Screen>(
    () => screenParam() || (introSeen() ? 'menu' : 'intro')
  );
  /**
   * The game in memory, which Continue resumes. A fresh page (or a reload)
   * starts with the autosave in slot 0, so Continue goes on from there.
   */
  const [game, setGame] = useState<GameState | null>(
    () => readAutosave()?.state ?? null
  );
  const [settings, setSettings] = useState(loadSettings);
  const [cinema, setCinema] = useState<string[] | null>(null);
  const [startup] = useState(() => !introSeen() && !screenParam());
  const { w: winW, h: winH } = useWindowSize();
  const scale = screenScale(winW, winH);
  const stage = useRef<HTMLDivElement>(null);
  const touched = useTouched();
  /** Device pixels per CSS pixel: it changes with the browser's zoom. */
  const [pixelRatio, setPixelRatio] = useState(1);
  /**
   * A game was started, continued or loaded since the page opened (the
   * EXE's Save flag). Opening straight on a game screen counts as playing.
   */
  const [started, setStarted] = useState(() => {
    const s = screenParam();
    return s === 'council' || s === 'battle';
  });
  /**
   * A test scenario being played, and the campaign to return to. Nothing of
   * a scenario is saved. Esc in it opens the main menu as in a campaign,
   * with Save off; a battle scenario ends on the Load screen, and a new or
   * loaded game ends any scenario.
   */
  const [test, setTest] = useState<{
    scenario: TestScenario;
    previous: GameState | null;
  } | null>(null);
  /** The campaign's battle waits, paused, behind the main menu and the screens opened from it. */
  const [battleHeld, setBattleHeld] = useState(false);
  /** Changes with every new or loaded game, so its battle never continues the previous game's. */
  const [gameId, setGameId] = useState(0);
  // The county selected in the council, kept while a battle or visit has the council unmounted.
  const [councilSel, setCouncilSel] = useState<{
    id: number;
    county: number;
  }>();
  /**
   * Progress since the last Save: the game changed, or a battle ran. Closing
   * or reloading the tab asks first while there is some.
   */
  const [unsaved, setUnsaved] = useState(false);
  const go = (s: Screen) => {
    if (s === 'battle') setUnsaved(true);
    if (s === 'battle' || s === 'council') setBattleHeld(false);
    else if (screen === 'battle') setBattleHeld(true);
    setScreen(s);
  };

  useEffect(
    () => audio.setVolumes(settings.sliders[0], settings.sliders[1]),
    [settings.sliders]
  );
  // Music per screen, as the EXE's MCI calls (see sounds.ts); the intro video
  // brings its own soundtrack.
  const battleCounty =
    test?.scenario.type === 'battle'
      ? test.scenario.county
      : (game?.battles[0]?.county ?? game?.visit);
  const [councilVisit] = useState(councilVisits);
  useEffect(() => {
    const music = musicFor(
      screen,
      !!cinema,
      battleCounty,
      councilVisit(screen)
    );
    if (music) audio.playMusic(music.tracks, { once: music.once });
    else audio.stopMusic();
  }, [screen, cinema, battleCounty, councilVisit]);
  const inCouncil = screen === 'council' && !cinema;
  const leaveCouncil = () => {
    audio.play(SFX.menuBack);
    go('menu');
  };
  // Esc in the council opens the main menu (the battle does the same from its own screen).
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && inCouncil) leaveCouncil();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }); // renewed every render: go() reads the current test scenario

  // The browser's own leave question; a test scenario is never saved, and a game that is over has nothing to lose.
  const warnOnLeave = unsaved && !test && !!game && !game.outcome;
  useEffect(() => {
    if (!warnOnLeave) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [warnOnLeave]);

  useEffect(() => {
    loadAssets()
      .then(setAssets)
      .catch((e: unknown) => setError(String(e)));
  }, []);
  // Another language: its art (menu labels, panels) and voices replace the current ones.
  useEffect(() => {
    const switchAssets = (lang: string) => {
      if (lang === assetLanguage()) return;
      setAssetLanguage(lang);
      audio.forgetSounds();
      Promise.all([loadArt(), loadMenuLayout()])
        .then(([art]) => setAssets((a) => (a ? { ...a, art } : a)))
        .catch((e: unknown) => setError(String(e)));
    };
    i18n.on('languageChanged', switchAssets);
    return () => i18n.off('languageChanged', switchAssets);
  }, []);
  useEffect(() => {
    const fit = () => setPixelRatio(devicePixelRatio || 1);
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, []);

  const startTest = (scenario: TestScenario, gd: GameData) => {
    setTest({ scenario, previous: test ? test.previous : game });
    setBattleHeld(false); // the campaign's battle resumes from its snapshot afterwards
    if (scenario.type === 'battle') {
      setScreen('battle');
    } else if (import.meta.env.VITE_TEST_SCENARIOS === 'true') {
      void import('./game/scenarios/test-scenarios').then((m) => {
        setGame(m.councilGame(gd, scenario));
        setScreen('council');
      });
    }
  };
  /**
   * A game loaded from a save ends any test scenario. Only real campaigns
   * are autosaved, and only with the Autosave option on.
   *
   * Films follow a change within one game. A new or loaded game is not the
   * one before it played on: its battles were not fought, so they have no
   * film, and a film still waiting from that game is dropped. (Such a film
   * would wait while the new game's battle runs and play as soon as Esc
   * left it, looking like Esc had lost the battle.)
   */
  const update = (s: GameState, loaded = false) => {
    if (loaded) {
      setTest(null);
      setCinema(null);
    } else if (game && !test) {
      const films = cinematicsFor(game, s);
      if (films.length) setCinema(films);
    }
    setGame(s);
    setUnsaved(!loaded);
    if ((!test || loaded) && settings.autosave)
      writeAutosave(`Week ${s.week}, ${s.year}`, s);
  };
  if (error) {
    return (
      <div style={{ color: '#f88', padding: 20 }}>
        Failed to load the game assets ({error}). They are committed under{' '}
        <code>public/assets/</code>; <code>npm run assets</code> rebuilds them
        from the original CDs (see docs/ASSETS.md).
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
  const testBattle = TestBattleScreen &&
    (screen === 'battle' || battleHeld) &&
    test?.scenario.type === 'battle' && (
      <Suspense fallback={null}>
        <TestBattleScreen
          art={art}
          gd={gd}
          scenario={test.scenario}
          settings={settings.sliders}
          active={screen === 'battle'}
          onMenu={() => go('menu')}
          onDone={(won) => {
            if (test.scenario.type === 'battle')
              setCinema([battleFilm(test.scenario.playerAttacks, won)]);
            // The scenario is over: the campaign from before it comes back.
            setGame(test.previous);
            setTest(null);
            go('load');
          }}
        />
      </Suspense>
    );
  const battle = !testBattle &&
    (screen === 'battle' || battleHeld) &&
    game &&
    inBattle(game) && (
      <BattleScreen
        key={gameId}
        {...common}
        game={game}
        settings={settings.sliders}
        active={screen === 'battle'}
        autosave={!test && settings.autosave}
        onGame={update}
      />
    );
  /** The autosave's hourglass shows in a campaign's council and battle, with the Autosave option on. */
  const indicator = settings.autosave && !test;
  const shell = (
    <div
      className="game-screen"
      style={{
        width: '100vw',
        height: '100vh',
        position: 'relative',
        overflow: 'hidden',
        background: '#000',
        cursor: cursorCss(
          art,
          screen === 'council' ? 'council' : 'menu',
          scale
        ),
        // No double-tap zoom: it holds back every tap, and a double tap on a county visits it.
        touchAction: 'manipulation',
      }}
    >
      <style>
        {
          '.game-screen *:not([data-own-cursor]) { cursor: inherit !important; }'
        }
      </style>
      <TouchHover area={stage} scale={scale} />
      {inCouncil && touched && <TouchMenuButton onClick={leaveCouncil} />}
      <div
        ref={stage}
        style={{
          ...stageStyle(scale),
          filter: cssFilter(settings.sliders),
          overflow: 'hidden',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          WebkitTouchCallout: 'none',
        }}
      >
        {screen === 'menu' && (
          <MainMenu
            {...common}
            // a game over frees the game in memory, so New Game asks nothing (FUN_00449017)
            hasGame={(!!game && game.outcome !== 'lost') || !!test}
            canSave={!test && canSaveGame(started, game)}
            onNew={() => {
              setStarted(true);
              setGameId((n) => n + 1);
              update(newGame(gd), true);
              go('battle');
            }}
            onContinue={() => {
              setStarted(true);
              go(
                test?.scenario.type === 'battle' || (game && inBattle(game))
                  ? 'battle'
                  : 'council'
              );
            }}
          />
        )}
        {(screen === 'load' || screen === 'save') && !cinema && (
          <LoadSave
            {...common}
            mode={screen}
            game={game}
            onLoad={(s) => {
              setStarted(true);
              setGameId((n) => n + 1);
              update(s, true);
              go(inBattle(s) ? 'battle' : 'council');
            }}
            onSaved={() => setUnsaved(false)}
            onScenario={(s) => startTest(s, gd)}
            autosave={settings.autosave}
          />
        )}
        {screen === 'options' && (
          <Options
            {...common}
            settings={settings}
            onChange={(v) => {
              // Turning the autosave on moves a manual save out of slot 0, which it then keeps.
              if (v.autosave && !settings.autosave) freeAutosaveSlot();
              setSettings(v);
            }}
          />
        )}
        {screen === 'credits' && <Credits {...common} />}
        {screen === 'intro' && <Intro {...common} startup={startup} />}
        {(screen === 'council' || screen === 'battle') && game && (
          <Council
            {...common}
            game={game}
            onGame={update}
            paused={!!cinema || screen !== 'council'}
            selected={councilSel?.id === gameId ? councilSel.county : undefined}
            onSelect={(county) => setCouncilSel({ id: gameId, county })}
            speed={settings.sliders[5]}
          />
        )}
        {indicator && inCouncil && <AutosaveIndicator art={art} />}
        {cinema && screen !== 'battle' && (
          <Cinema
            art={art}
            names={cinema}
            onDone={() => {
              setCinema(null);
              // The EXE shows nothing after the End or Hang film that we know of.
              if (game?.outcome) go('menu');
            }}
          />
        )}
      </div>
    </div>
  );
  // The battle keeps its place in the tree, so it stays loaded while another screen is open over it.
  return (
    <EnhancedGraphicsContext.Provider
      value={settings.enhancedGraphics ? scale * pixelRatio : 0}
    >
      <TextResolutionContext.Provider value={scale * pixelRatio}>
        {screen === 'menu' && needsRotate(winW, winH) && <RotateCard />}
        {battle}
        {battle && indicator && screen === 'battle' && (
          <AutosaveIndicator art={art} fixed scale={scale} />
        )}
        {testBattle}
        {(battle || testBattle) && screen === 'battle' && (
          <FullscreenButton
            style={{
              // left of the touch Menu button, at its size and look
              position: 'fixed',
              top: 'max(8px, env(safe-area-inset-top))',
              right: 'calc(max(8px, env(safe-area-inset-right)) + 84px)',
              width: 44,
              height: 44,
              color: '#f3e6c4',
              background: '#5a3a14d0',
              border: '2px solid #2a1a08',
              borderRadius: 0,
              touchAction: 'manipulation',
              zIndex: 10,
            }}
          />
        )}
        {!((battle || testBattle) && screen === 'battle') && shell}
      </TextResolutionContext.Provider>
    </EnhancedGraphicsContext.Provider>
  );
}
