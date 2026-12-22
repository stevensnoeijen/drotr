import { useEffect, useRef } from 'react';

import { audio, SFX } from '../audio/sounds';
import { noModifier, typing } from './menu-keys';

/**
 * The hotkeys of the buttons on the Options, Load and Save panels (FUN_0041e350 gives each button its key,
 * FUN_0045db60's last argument; FUN_0045dbe0 takes it unless Ctrl is held): Enter is OK, Esc is Cancel and, on
 * Options, D is Default. A key makes the button's click sound (0x53). `other` gets every other key (the Load and
 * Save panels' slot keys). A key held on does not repeat.
 */
export function usePanelKeys(keys: {
  ok: () => void;
  cancel: () => void;
  defaults?: () => void;
  other?: (e: KeyboardEvent) => void;
}) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!noModifier(e)) return;
      const k = latest.current;
      const press =
        e.key === 'Enter'
          ? k.ok
          : e.key === 'Escape'
            ? k.cancel
            : e.key.toLowerCase() === 'd' && !typing(e)
              ? k.defaults
              : undefined;
      if (!press) return k.other?.(e);
      e.preventDefault();
      if (e.repeat) return;
      audio.play(SFX.menuClick);
      press();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
}
