import { useEffect, useRef } from 'react';

import type { Art } from '../data/assets';
import { ArtImage } from '../ui/art-image';

/** The "Leave? Y/N" plate of BATTLE.ART (rect pointer 0x492250); on the Dutch sheet it reads "Verlaten J/N". */
const PLATE = { x: 320, y: 3747, w: 119, h: 52 };
/** Where the two answers are written on the plate, as x ranges in art pixels. */
const YES = { x: 76, w: 18 };
const NO = { x: 94, w: 22 };
const ZOOM = 3;

/** J is the yes of the Dutch plate. Esc for no is ours: the original only polls Y and N. */
const ANSWERS: Record<string, 'yes' | 'no'> = {
  y: 'yes',
  j: 'yes',
  n: 'no',
  escape: 'no',
};

/**
 * The original's question before a battle is given up (0x44f9e7). The battle
 * must stand still while it is open. A key answers when it is let go, as in
 * the original: the battle has its own orders on N and Esc, and a key still
 * held down would reach those.
 */
export function LeaveDialog({
  art,
  onYes,
  onNo,
}: {
  art: Art;
  onYes: () => void;
  onNo: () => void;
}) {
  const answer = useRef({ yes: onYes, no: onNo });
  useEffect(() => {
    answer.current = { yes: onYes, no: onNo };
  });
  useEffect(() => {
    // Only keys pressed while the question is open count.
    const pressed = new Set<string>();
    const down = (e: KeyboardEvent) => {
      if (!e.repeat) pressed.add(e.key.toLowerCase());
    };
    const up = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (pressed.delete(key) && key in ANSWERS) answer.current[ANSWERS[key]]();
    };
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
    };
  }, []);
  const choice = (
    { x, w }: { x: number; w: number },
    id: string,
    label: string,
    onClick: () => void
  ) => (
    <button
      data-testid={id}
      title={label}
      aria-label={label}
      onClick={onClick}
      style={{
        position: 'absolute',
        left: x * ZOOM,
        top: 12 * ZOOM,
        width: w * ZOOM,
        height: 28 * ZOOM,
        background: 'none',
        border: 'none',
        cursor: 'pointer',
      }}
    />
  );
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Leave the battle?"
      data-testid="leave-dialog"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: '#0008',
      }}
    >
      <div
        style={{
          position: 'relative',
          width: PLATE.w * ZOOM,
          height: PLATE.h * ZOOM,
        }}
      >
        <ArtImage
          art={art}
          sheet="battle"
          src={PLATE}
          style={{ width: PLATE.w * ZOOM, height: PLATE.h * ZOOM }}
        />
        {choice(YES, 'leave-yes', 'Yes, give up the battle', onYes)}
        {choice(NO, 'leave-no', 'No, fight on', onNo)}
      </div>
    </div>
  );
}
