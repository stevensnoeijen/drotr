import { cssFilter } from '../ui/settings';
import { useContext, useEffect, useRef, useState } from 'react';
import type { Screen } from './screen';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import {
  applyBattle,
  endVisit,
  fighting,
  type GameState,
} from '../campaign/state';
import { countyBuildings } from '../campaign/construction';
import { MAX_LEVEL, upgradedKinds } from '../campaign/levels';
import {
  startBattle,
  type BattleHandle,
  type BattleResult,
} from '../battle/battle';
import { EnhancedGraphicsContext } from '../ui/enhanced-graphics';
import { CheatText } from './cheat-text';
import { LeaveDialog } from './leave-dialog';
import { TouchMenuButton } from './touch-menu-button';
import { useBattleHelp } from './use-battle-help';
import { writeAutosave } from '../campaign/save';
import { intelLevel } from '../campaign/spies';
import { resumable } from '../battle/snapshot';

/**
 * Battle mode for the first pending battle, or for a visit to a county of
 * ours with no battle (`GameState.visit`); the result is written back into
 * the campaign. While not `active` the battle waits behind the main menu:
 * hidden and paused, but still loaded, so it goes on exactly as it was.
 */
export function BattleScreen({
  art,
  gd,
  go,
  game,
  settings,
  active,
  autosave = true,
  onGame,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  settings: number[];
  active: boolean;
  /** False while a test scenario is played: nothing of it is saved. */
  autosave?: boolean;
  onGame: (s: GameState) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<BattleHandle | null>(null);
  const enhanced = useContext(EnhancedGraphicsContext) > 0;
  const enhancedRef = useRef(enhanced);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [cheatText, setCheatText] = useState(false);
  // The Leave order asks before it gives up the battle, which stands still meanwhile.
  const [asking, setAsking] = useState(false);
  // The F1 help stands over the battle, which stands still meanwhile.
  const help = useBattleHelp({
    art,
    handle,
    enabled: active && !asking && !result,
    speed: settings[5],
  });
  // The latest campaign, and whether the battle is on screen, for the autosave timer.
  const gameRef = useRef(game);
  const activeRef = useRef(active);
  const autosaveRef = useRef(autosave);
  useEffect(() => {
    gameRef.current = game;
    activeRef.current = active;
    autosaveRef.current = autosave;
  });
  // A pending battle goes first; a visit only starts with none pending.
  const b = game.battles[0] as (typeof game.battles)[number] | undefined;
  const visit = !b;
  const county = b ? b.county : game.visit!;
  const playerAttacks = b?.attacker === 'player';
  const here = game.counties[county];
  // Only to a neighbouring county of ours (0x44cdee), so not from the opening battle for Fagaras.
  const canLeave = gd.counties[county].neighbours.some(
    (i) => game.counties[i].owner === 'player'
  );
  useEffect(() => {
    let dead = false;
    const el = host.current!;
    startBattle(
      el,
      art,
      gd,
      {
        county,
        from: b?.from ?? county,
        // A visit fields the county's own troops, with no enemy.
        player: !b
          ? fighting(here.army)
          : playerAttacks
            ? b.attackers
            : b.defenders,
        enemy: !b ? {} : playerAttacks ? b.defenders : b.attackers,
        playerAttacks,
        visit,
        speed: settings[5],
        scrollSpeed: settings[6],
        canLeave,
        ownCounty: here.owner === 'player',
        spyLevel: intelLevel(here),
        buildings: countyBuildings(gd, game, county),
        damage: here.damage,
        fog: here.fog,
        positions: playerAttacks ? undefined : here.positions,
        upgraded: upgradedKinds(game.armament),
        // The county's units bring their wounds and blows; the attackers arrive fresh.
        conditions: playerAttacks
          ? [undefined, here.conditions]
          : [here.conditions, undefined],
        resume:
          game.battleSnapshot?.county === county &&
          resumable(game.battleSnapshot, visit)
            ? game.battleSnapshot
            : undefined,
        // STRONGERSTEEL / BETTERBRICKS raise the campaign's level at once, so a save made now keeps it.
        onRaise: (track) => {
          const g = gameRef.current;
          const level = Math.min(MAX_LEVEL[track], g[track] + 1);
          onGame({ ...g, [track]: level });
        },
        onCheatText: () => setCheatText(true),
        onHelp: () => help.show(),
      },
      (r) => !dead && setResult(r),
      () => !dead && setAsking(true)
    ).then((h) => {
      if (dead) {
        h.destroy();
        return;
      }
      handle.current = h;
      h.setEnhancedGraphics(enhancedRef.current);
    });
    // Autosave every 15 s, with the battle as it stands, so a reload goes on from there.
    const t = setInterval(() => {
      const h = handle.current;
      if (
        !h ||
        !activeRef.current ||
        !autosaveRef.current ||
        gameRef.current.outcome
      )
        return;
      const s = { ...gameRef.current, battleSnapshot: h.snapshot() };
      writeAutosave(
        `${visit ? 'Visit' : 'Battle'}, week ${s.week}, ${s.year}`,
        s
      );
    }, 15000);
    return () => {
      dead = true;
      clearInterval(t);
      handle.current?.destroy();
      handle.current = null;
      el.replaceChildren();
    };
  }, [b, game.visit]); // eslint-disable-line react-hooks/exhaustive-deps -- one Pixi battle per pending battle or visit
  useEffect(() => {
    handle.current?.setSettings(settings[5], settings[6]);
  }, [settings]);
  useEffect(() => {
    enhancedRef.current = enhanced;
    handle.current?.setEnhancedGraphics(enhanced);
  }, [enhanced]);
  useEffect(() => {
    handle.current?.setPaused(!active || asking || help.open);
  }, [active, asking, help.open]);
  // Esc opens the main menu, which pauses this battle until Continue
  // (FUN_0044ba30 at 0x44d441: the main menu, with Continue going back to
  // battle mode, 0x46ff58 = 2). It never ends the battle, the opening one
  // included. The battle as it stands is stored in the game and the
  // autosave, for Save and for a page reload. While the PAUSE key holds the
  // battle the original runs no battle input, so Esc does nothing then; the
  // leave question takes Esc as its no.
  const canOpenMenu = active && !asking && !help.open && !result;
  const openMenu = () => {
    const h = handle.current;
    if (!canOpenMenu || !h || h.keyPaused()) return;
    onGame({ ...gameRef.current, battleSnapshot: h.snapshot() });
    go('menu');
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openMenu();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  const finish = () => {
    if (!result) return;
    // A visit keeps where the troops stand and skips the battle's outcome (FUN_00449017).
    if (!b) {
      onGame(
        endVisit(game, result.survivors[0], {
          conditions: { defender: result.conditions[0] },
          damage: result.damage,
          positions: result.positions,
        })
      );
      go('council');
      return;
    }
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
          conditions: {
            attacker: result.conditions[pa],
            defender: result.conditions[pd],
          },
          damage: result.damage,
          fog: result.fog,
          positions: result.positions,
        }
      ),
      battleSnapshot: undefined,
    });
    go('council');
  };
  // The battle ends without a word, as in the original (FUN_00449017): its
  // film plays and the council follows. Behind the main menu it waits.
  const finished = useRef(false);
  useEffect(() => {
    if (!active || !result || finished.current) return;
    finished.current = true;
    finish();
  });
  return (
    <div
      style={{
        // Out of the flow, and hidden rather than not displayed: the canvas
        // keeps its size (and the camera its place) behind the main menu.
        position: 'fixed',
        inset: 0,
        visibility: active ? 'visible' : 'hidden',
        background: '#000',
        overflow: 'hidden',
        // The Options sliders colour the battle like every other screen.
        filter: cssFilter(settings),
      }}
    >
      {/* the battle canvas, with its side panel drawn in Pixi */}
      <div
        ref={host}
        data-testid="battle"
        style={{ width: '100%', height: '100%', position: 'relative' }}
      />
      {canOpenMenu && <TouchMenuButton onClick={openMenu} />}
      {cheatText && <CheatText onDone={() => setCheatText(false)} />}
      {help.screen}
      {active && asking && !result && (
        <LeaveDialog
          art={art}
          onYes={() => {
            setAsking(false);
            handle.current?.retreat();
          }}
          onNo={() => setAsking(false)}
        />
      )}
    </div>
  );
}
