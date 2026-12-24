import { cssFilter } from '../ui/settings';
import { useContext, useEffect, useRef, useState } from 'react';

import { startBattle, type BattleHandle } from '../battle/battle';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { scenarioSetup } from '../scenarios/scenario-deploy';
import type { BattleScenario } from '../scenarios/test-scenarios';
import { EnhancedGraphicsContext } from '../ui/enhanced-graphics';
import { CheatText } from './cheat-text';
import { LeaveDialog } from './leave-dialog';
import { TouchMenuButton } from './touch-menu-button';
import { useBattleHelp } from './use-battle-help';

/**
 * A test scenario's battle. Not part of a campaign: nothing is saved, and
 * its end only tells the caller whether it was won. Like a campaign battle,
 * it waits paused behind the main menu.
 */
export function TestBattleScreen({
  art,
  gd,
  scenario,
  settings,
  active,
  onMenu,
  onDone,
}: {
  art: Art;
  gd: GameData;
  scenario: BattleScenario;
  settings: number[];
  /** False while it waits, paused and hidden, behind the main menu. */
  active: boolean;
  /** Esc: the main menu, as in a campaign battle (0x44d441). */
  onMenu: () => void;
  onDone: (won: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<BattleHandle | null>(null);
  const enhanced = useContext(EnhancedGraphicsContext) > 0;
  const enhancedRef = useRef(enhanced);
  const [cheatText, setCheatText] = useState(false);
  // The Leave order asks before it gives up the battle, which stands still meanwhile.
  const [asking, setAsking] = useState(false);
  // An end that came in behind the menu waits until the battle is back on screen.
  const [won, setWon] = useState<boolean | null>(null);
  // The F1 help stands over the battle, which stands still meanwhile.
  const help = useBattleHelp({
    art,
    handle,
    enabled: active && !asking && won === null,
    speed: settings[5],
  });
  useEffect(() => {
    let dead = false;
    const el = host.current!;
    startBattle(
      el,
      art,
      gd,
      // A scenario has no campaign, so STRONGERSTEEL and BETTERBRICKS have no level to raise.
      {
        ...scenarioSetup(scenario, settings[5], settings[6]),
        onCheatText: () => setCheatText(true),
        onHelp: () => help.show(),
      },
      (r) => !dead && setWon(r.winner === 0),
      () => !dead && setAsking(true)
    ).then((h) => {
      if (dead) {
        h.destroy();
        return;
      }
      handle.current = h;
      h.setEnhancedGraphics(enhancedRef.current);
    });
    return () => {
      dead = true;
      handle.current?.destroy();
      handle.current = null;
      el.replaceChildren();
    };
  }, [scenario]); // eslint-disable-line react-hooks/exhaustive-deps -- one Pixi battle per scenario; settings are pushed below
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
  useEffect(() => {
    if (active && won !== null) onDone(won);
  }, [active, won]); // eslint-disable-line react-hooks/exhaustive-deps -- the end is reported once
  // Esc opens the main menu, as in a campaign battle: not while the PAUSE
  // key holds the battle, and the leave question takes it as its no.
  const canOpenMenu = active && !asking && !help.open && won === null;
  const openMenu = () => {
    if (canOpenMenu && handle.current && !handle.current.keyPaused()) onMenu();
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') openMenu();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        visibility: active ? 'visible' : 'hidden',
        background: '#000',
        overflow: 'hidden',
        // The Options sliders colour the battle like every other screen.
        filter: cssFilter(settings),
      }}
    >
      <div
        ref={host}
        data-testid="battle"
        style={{ width: '100%', height: '100%', position: 'relative' }}
      />
      {canOpenMenu && <TouchMenuButton onClick={openMenu} />}
      {cheatText && <CheatText onDone={() => setCheatText(false)} />}
      {help.screen}
      {asking && (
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
