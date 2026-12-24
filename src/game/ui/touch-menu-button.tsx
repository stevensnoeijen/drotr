import { useEffect, useState } from 'react';

import { FONT } from './text';

/** Whether the last press was a finger's rather than the mouse's: a device can have both. */
export function useTouched(): boolean {
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const down = (e: PointerEvent) => setTouched(e.pointerType === 'touch');
    addEventListener('pointerdown', down, true);
    return () => removeEventListener('pointerdown', down, true);
  }, []);
  return touched;
}

/**
 * Stands in for Esc where a finger has no other way to the main menu. Remake chrome, not part of the original
 * screen: drawn like the main menu's disclaimer in the window's corner, on a phone beside the screen and not over it.
 */
export function TouchMenuButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      data-testid="touch-menu"
      onClick={onClick}
      style={{
        position: 'absolute',
        left: 8,
        top: 8,
        zIndex: 10,
        minWidth: 56,
        minHeight: 40,
        fontFamily: FONT,
        fontSize: 16,
        color: '#ffe6a0',
        background: '#000000c0',
        border: '1px solid #c8a050',
        borderRadius: 3,
      }}
    >
      Menu
    </button>
  );
}
