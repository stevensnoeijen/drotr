import { useEffect, useRef, useState } from 'react';
import type { Screen } from './screen';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { applyBattle, inBattle, type GameState } from '../campaign/state';
import { countyBuildings } from '../campaign/construction';
import { MAX_LEVEL, upgradedKinds } from '../campaign/levels';
import {
  startBattle,
  type BattleHandle,
  type BattleResult,
} from '../battle/battle';
import { BattleOutcome } from './battle-outcome';
import { CheatText } from './cheat-text';
import { cursorCss } from '../ui/cursor';
import { GameMenu } from './game-menu';
import { writeSave } from '../campaign/save';

/** Battle mode for the first pending battle; the result is written back into the campaign. */
export function BattleScreen({
  art,
  gd,
  go,
  game,
  settings,
  onSettings,
  onGame,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  settings: number[];
  onSettings: (v: number[]) => void;
  onGame: (s: GameState) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<BattleHandle | null>(null);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [menu, setMenu] = useState(false);
  const [cheatText, setCheatText] = useState(false);
  // The latest campaign, for the autosave timer.
  const gameRef = useRef(game);
  useEffect(() => {
    gameRef.current = game;
  });
  const b = game.battles[0];
  const playerAttacks = b.attacker === 'player';
  const canLeave = game.counties.some((c) => c.owner === 'player'); // the opening battle for Fagaras: nowhere to retreat
  /** The campaign with the battle as it stands now, for saving from the Esc menu (and the autosave when it opens). */
  const [withBattle, setWithBattle] = useState(game);
  useEffect(() => {
    let dead = false;
    const el = host.current!;
    startBattle(
      el,
      art,
      gd,
      {
        county: b.county,
        from: b.from,
        player: playerAttacks ? b.attackers : b.defenders,
        enemy: playerAttacks ? b.defenders : b.attackers,
        playerAttacks,
        speed: settings[5],
        scrollSpeed: settings[6],
        canLeave,
        ownCounty: game.counties[b.county].owner === 'player',
        buildings: countyBuildings(gd, game, b.county),
        damage: game.counties[b.county].damage,
        knownMap: !!game.counties[b.county].intel?.map,
        upgraded: upgradedKinds(game.armament),
        veterans: playerAttacks
          ? [b.veterans ?? {}, game.counties[b.county].veterans ?? {}]
          : [game.counties[b.county].veterans ?? {}, b.veterans ?? {}],
        health: playerAttacks
          ? [b.health ?? 1, game.counties[b.county].health ?? 1]
          : [game.counties[b.county].health ?? 1, b.health ?? 1],
        resume:
          game.battleSnapshot?.county === b.county
            ? game.battleSnapshot
            : undefined,
        // STRONGERSTEEL / BETTERBRICKS raise the campaign's level at once, so a save made now keeps it.
        onRaise: (track) => {
          const g = gameRef.current;
          const level = Math.min(MAX_LEVEL[track], g[track] + 1);
          onGame({ ...g, [track]: level });
          // Typed in the game menu: a save made there has the new level too.
          setWithBattle((s) => ({ ...s, [track]: level }));
        },
        onCheatText: () => setCheatText(true),
      },
      (r) => !dead && setResult(r)
    ).then((h) => {
      if (dead) {
        h.destroy();
        return;
      }
      handle.current = h;
    });
    // Autosave every 15 s.
    const t = setInterval(() => {
      const h = handle.current;
      if (!h || gameRef.current.outcome) return;
      const s = { ...gameRef.current, battleSnapshot: h.snapshot() };
      writeSave('auto', `Battle, week ${s.week}, ${s.year}`, s);
    }, 15000);
    return () => {
      dead = true;
      clearInterval(t);
      handle.current?.destroy();
      handle.current = null;
      el.replaceChildren();
    };
  }, [b]); // eslint-disable-line react-hooks/exhaustive-deps -- one Pixi battle per pending battle
  useEffect(() => {
    handle.current?.setPaused(menu);
  }, [menu]);
  useEffect(() => {
    if (!menu || !handle.current) return;
    const s = { ...game, battleSnapshot: handle.current.snapshot() };
    setWithBattle(s);
    writeSave('auto', `Battle, week ${s.week}, ${s.year}`, s);
  }, [menu]); // eslint-disable-line react-hooks/exhaustive-deps -- snapshot once per menu opening
  useEffect(() => {
    handle.current?.setSettings(settings[5], settings[6]);
  }, [settings]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !result) setMenu((m) => !m);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [result]);
  const finish = () => {
    if (!result) return;
    const playerWon = result.winner === 0;
    const [mine, theirs] = result.survivors;
    const winner = playerWon === playerAttacks ? 'attacker' : 'defender';
    const pa = playerAttacks ? 0 : 1,
      pd = 1 - pa; // result index of the attacker and the defender
    onGame({
      ...applyBattle(
        gd,
        game,
        b,
        winner,
        playerAttacks ? mine : theirs,
        playerAttacks ? theirs : mine,
        {
          veterans: {
            attacker: result.veterans[pa],
            defender: result.veterans[pd],
          },
          health: { attacker: result.health[pa], defender: result.health[pd] },
          damage: result.damage,
        }
      ),
      battleSnapshot: undefined,
    });
    go('council');
  };
  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      {/* the battle canvas, with its side panel drawn in Pixi */}
      <div
        ref={host}
        data-testid="battle"
        style={{ width: '100%', height: '100%', position: 'relative' }}
      />
      {menu && !result && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            background: '#0006',
          }}
        >
          <div
            style={{
              width: 640,
              height: 480,
              position: 'relative',
              transform: `scale(${Math.min(innerWidth / 640, innerHeight / 480)})`,
              cursor: cursorCss(art, 'menu'),
            }}
          >
            <GameMenu
              art={art}
              gd={gd}
              go={(sc) => {
                if (sc === 'menu') onGame(withBattle);
                go(sc);
              }}
              game={withBattle}
              settings={settings}
              onSettings={onSettings}
              onLoad={(s) => {
                onGame(s);
                go(inBattle(s) ? 'battle' : 'council');
              }}
              onClose={() => setMenu(false)}
            />
          </div>
        </div>
      )}
      {cheatText && <CheatText onDone={() => setCheatText(false)} />}
      {result && (
        <BattleOutcome
          result={result}
          victory={`The field of ${gd.counties[b.county].name} is ours.`}
          defeat={`Our army has been driven from ${gd.counties[b.county].name}.`}
          button="Return to the council"
          onDone={finish}
        />
      )}
    </div>
  );
}
