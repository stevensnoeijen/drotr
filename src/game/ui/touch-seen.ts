import { useSyncExternalStore } from 'react';

let seen = false;
const listeners = new Set<() => void>();

// Listens from the start, so a battle knows of a tap on the main menu before it.
const onDown = (e: PointerEvent) => {
  if (e.pointerType !== 'touch') return;
  seen = true;
  removeEventListener('pointerdown', onDown, true);
  listeners.forEach((l) => l());
};
addEventListener('pointerdown', onDown, true);

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/**
 * Whether a finger has touched the page yet. Told by the input that comes
 * in, not by the device: a touchscreen laptop used with its mouse says no.
 */
export const useTouchSeen = () => useSyncExternalStore(subscribe, () => seen);
