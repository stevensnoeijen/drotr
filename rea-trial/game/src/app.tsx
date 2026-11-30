import { useEffect, useState } from 'react';
import { ArtLibrary } from './data/art';
import type { GameData } from './data/gamedata';
import { cinematicsFor, inBattle, newGame, type GameState } from './campaign/state';
import { readSave, writeSave } from './campaign/save';
import { cssFilter, loadSettings } from './ui/settings';
import { MainMenu } from './screens/main-menu';
import { LoadSave } from './screens/load-save';
import { Options } from './screens/options';
import { Cinema, Credits, Intro, introSeen } from './screens/credits';
import { Council } from './screens/council';
import { BattleScreen } from './screens/battle-screen';
import { FONT } from './ui/text';
import { GameMenu } from './screens/game-menu';
import { cursorCss } from './ui/cursor';
import { audio, battleTrack, COUNCIL_TRACKS, SFX } from './audio/audio';

export type Screen = 'menu' | 'load' | 'save' | 'options' | 'credits' | 'intro' | 'council' | 'battle';
const BASE = '/assets';

export function App() {
  const [assets, setAssets] = useState<{ art: ArtLibrary; gd: GameData } | null>(null);
  const [error, setError] = useState<string>();
  const [screen, setScreen] = useState<Screen>(() => (new URLSearchParams(location.search).get('screen') as Screen) || (introSeen() ? 'menu' : 'intro'));
  const [game, setGame] = useState<GameState | null>(() => readSave('auto')?.state ?? null);
  const [settings, setSettings] = useState(loadSettings);
  const [cinema, setCinema] = useState<string[] | null>(null);
  const [startup] = useState(() => !introSeen() && !new URLSearchParams(location.search).get('screen'));
  const [scale, setScale] = useState(1);
  const [menu, setMenu] = useState(false);
  useEffect(() => audio.setVolumes(settings[0], settings[1]), [settings]);
  // music per screen, as the EXE's MCI calls (see audio.ts); the intro video brings its own soundtrack
  useEffect(() => {
    if (screen === 'intro') audio.stopMusic();
    else if (screen === 'credits') audio.playMusic([7]);
    else if (screen === 'council') audio.playMusic(COUNCIL_TRACKS);
    else if (screen === 'battle' && game?.battles[0]) audio.playMusic([battleTrack(game.battles[0].county)]);
    else audio.playMusic([2]);
  }, [screen, game?.battles[0]?.county]); // eslint-disable-line react-hooks/exhaustive-deps -- only screen/battle county pick the track
  useEffect(() => { if (menu) audio.play(SFX.menuBack); }, [menu]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && screen === 'council' && !cinema) setMenu((m) => !m); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [screen, cinema]);
  useEffect(() => setMenu(false), [screen]);

  useEffect(() => {
    const font = new FontFace('Antqua', `url(${BASE}/antqua.ttf)`);
    Promise.all([ArtLibrary.load(BASE, ['menu', 'council', 'battle', 'credits', 'demo', 'loading']), fetch(`${BASE}/gamedata.json`).then((r) => r.json()), font.load().then((f) => document.fonts.add(f)),
      new FontFace('Uncial', 'url(/fonts/uncial-antiqua.woff2)').load().then((f) => document.fonts.add(f)).catch(() => undefined)])
      .then(([art, gd]) => setAssets({ art, gd })).catch((e) => setError(String(e)));
  }, []);
  useEffect(() => { const fit = () => setScale(Math.max(1, Math.min(innerWidth / 640, innerHeight / 480))); fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit); }, []);

  const update = (s: GameState) => {
    if (game) { const films = cinematicsFor(game, s); if (films.length) setCinema(films); }
    setGame(s); writeSave('auto', `Week ${s.week}, ${s.year}`, s);
  };
  if (error) return <div style={{ color: '#f88', padding: 20 }}>Failed to load assets ({error}). Run <code>npm run assets</code> first.</div>;
  if (!assets) return <div style={{ color: '#ccc', padding: 20, fontFamily: FONT }}>Loading…</div>;
  const { art, gd } = assets;
  const common = { art, gd, go: setScreen };
  // The battle canvas fills the window; every other screen is the original 640x480 layout scaled up.
  if (screen === 'battle' && game?.battles[0] && !game.outcome) return <BattleScreen {...common} game={game} settings={settings} onSettings={setSettings} onGame={update} />;
  return (
    <div className="game-screen" style={{ width: '100vw', height: '100vh', display: 'grid', placeItems: 'center', background: '#000', cursor: cursorCss(art, screen === 'council' ? 'council' : 'menu', scale) }}>
      <style>{'.game-screen *:not([data-own-cursor]) { cursor: inherit !important; }'}</style>
      <div style={{ width: 640, height: 480, position: 'relative', transform: `scale(${scale})`, filter: cssFilter(settings), overflow: 'hidden', userSelect: 'none' }}>
        {screen === 'menu' && <MainMenu {...common} hasGame={!!game} onNew={() => { update(newGame(gd)); setScreen('battle'); }} onContinue={() => setScreen(game && inBattle(game) ? 'battle' : 'council')} />}
        {(screen === 'load' || screen === 'save') && <LoadSave {...common} mode={screen} game={game} onLoad={(s) => { update(s); setScreen(inBattle(s) ? 'battle' : 'council'); }} />}
        {screen === 'options' && <Options {...common} settings={settings} onChange={setSettings} />}
        {screen === 'credits' && <Credits {...common} />}
        {screen === 'intro' && <Intro {...common} startup={startup} />}
        {(screen === 'council' || screen === 'battle') && game && <Council {...common} game={game} onGame={update} paused={menu || !!cinema || screen !== 'council'} />}
        {cinema && screen !== 'battle' && <Cinema art={art} names={cinema} onDone={() => setCinema(null)} />}
        {menu && screen === 'council' && game && <GameMenu {...common} game={game} settings={settings} onSettings={setSettings} onLoad={(s) => { update(s); setMenu(false); if (inBattle(s)) setScreen('battle'); }} onClose={() => setMenu(false)} />}
      </div>
    </div>
  );
}
