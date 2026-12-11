import { useEffect, useRef, useState } from 'react';

import {
  startBattle,
  type BattleHandle,
  type BattleResult,
} from '../battle/battle';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { scenarioSetup } from '../scenarios/scenario-deploy';
import type { BattleScenario } from '../scenarios/test-scenarios';
import { BattleOutcome } from './battle-outcome';
import { CheatText } from './cheat-text';
import { LeaveDialog } from './leave-dialog';

/**
 * A test scenario's battle. Not part of a campaign: nothing is saved, and
 * after the outcome the player goes back to the Load screen.
 */
export function TestBattleScreen({
  art,
  gd,
  scenario,
  settings,
  onDone,
}: {
  art: Art;
  gd: GameData;
  scenario: BattleScenario;
  settings: number[];
  onDone: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<BattleHandle | null>(null);
  const [result, setResult] = useState<BattleResult | null>(null);
  const [cheatText, setCheatText] = useState(false);
  // The Council button asks before it gives up the battle, which stands still meanwhile.
  const [asking, setAsking] = useState(false);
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
      },
      (r) => !dead && setResult(r),
      () => !dead && setAsking(true)
    ).then((h) => {
      if (dead) {
        h.destroy();
        return;
      }
      handle.current = h;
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
    handle.current?.setPaused(asking);
  }, [asking]);
  // There is no campaign to open the main menu over, so Esc is the Council
  // button here. While the question is open, Esc answers it instead.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.repeat && !asking)
        handle.current?.askRetreat();
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [asking]);
  return (
    <div
      style={{
        width: '100vw',
        height: '100vh',
        background: '#000',
        overflow: 'hidden',
      }}
    >
      <div
        ref={host}
        data-testid="battle"
        style={{ width: '100%', height: '100%', position: 'relative' }}
      />
      {cheatText && <CheatText onDone={() => setCheatText(false)} />}
      {asking && !result && (
        <LeaveDialog
          art={art}
          onYes={() => {
            setAsking(false);
            handle.current?.retreat();
          }}
          onNo={() => setAsking(false)}
        />
      )}
      {result && (
        <BattleOutcome
          result={result}
          victory="The test battle is won."
          defeat="The test battle is lost."
          button="Back to the Load screen"
          onDone={onDone}
        />
      )}
    </div>
  );
}
