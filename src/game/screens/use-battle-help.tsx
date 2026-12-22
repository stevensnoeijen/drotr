import { useEffect, useMemo, useState, type RefObject } from 'react';

import type { BattleHandle } from '../battle/battle';
import type { Art } from '../data/assets';
import { HelpScreen, HelpStage } from './help-screen';
import { helpScrolls } from './help-scroll';
import { helpScreenLines } from './help-text';

/**
 * The battle's F1 help for a battle screen. F1 or H open it (FUN_0044ba30 tests the H key alone, not Ctrl, though
 * the help text says Ctrl+H), so does `show`, which the panel's status box calls. `enabled` is false while
 * something else has the battle, the main menu or the leave question; like the rest of the battle input the keys
 * do not work while the PAUSE key holds the battle. The screen stands over the battle, which the caller holds
 * still while `open`.
 */
export function useBattleHelp({
  art,
  handle,
  enabled,
  speed,
}: {
  art: Art;
  handle: RefObject<BattleHandle | null>;
  enabled: boolean;
  /** The Game speed slider. */
  speed: number;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'F1' && e.key.toLowerCase() !== 'h') return;
      if (!enabled || !handle.current || handle.current.keyPaused()) return;
      if (e.key === 'F1') e.preventDefault();
      if (!e.repeat) setOpen(true);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  const lines = useMemo(() => (open ? helpScreenLines('battle') : []), [open]);
  return {
    open,
    show: () => setOpen(true),
    screen: open && enabled && (
      <HelpStage art={art}>
        <HelpScreen
          art={art}
          lines={lines}
          scroll={helpScrolls.battle}
          speed={speed}
          onClose={() => setOpen(false)}
        />
      </HelpStage>
    ),
  };
}
