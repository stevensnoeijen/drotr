import { useEffect } from 'react';

import { CELL, textStyle } from '../ui/text';

/**
 * The PERSIMONSSON screen (FUN_00414070): seven lines drawn with the normal
 * text routine at the x = 160 and the y of each line, over the paused
 * battle, while its sample plays; the EXE then sleeps 2 s. The text is the
 * English build's; the Dutch EXE holds the same English strings.
 */
export const CHEAT_TEXT: readonly { y: number; text: string }[] = [
  {
    y: 100,
    text: "Yes it's true, here comes the facts everyone should know about Per:",
  },
  {
    y: 140,
    text: '- Per has decorated his 2:room flat with the sweetest pink pipes',
  },
  {
    y: 160,
    text: "- The masterful recording you've just heard is produced by Per during",
  },
  { y: 180, text: '  his time as a famous(?!?) voice actor.' },
  {
    y: 200,
    text: '- He also claims that his Grandfather is old but sweet... ',
  },
  {
    y: 220,
    text: '- His best friend can be seen on Swedish television dressed in a green suite',
  },
  { y: 240, text: '  and with a boiling pot on his head!!' },
];
export const CHEAT_TEXT_X = 160;
/** How long the text stays: the handler's Sleep(2000). */
export const CHEAT_TEXT_MS = 2000;

/** The text on the original's 640x480 grid, scaled to the window like the other screens, gone after `CHEAT_TEXT_MS`. */
export function CheatText({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, CHEAT_TEXT_MS);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div
      data-testid="cheat-text"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: '#0006',
        pointerEvents: 'none',
        // Also shown over the main menu, while the battle waits hidden behind it.
        visibility: 'visible',
        zIndex: 10,
      }}
    >
      <div
        style={{
          width: 640,
          height: 480,
          position: 'relative',
          transform: `scale(${Math.min(innerWidth / 640, innerHeight / 480)})`,
        }}
      >
        {CHEAT_TEXT.map((l) => (
          <div
            key={l.y}
            style={{
              ...textStyle(CELL.normal),
              position: 'absolute',
              left: CHEAT_TEXT_X,
              top: l.y,
            }}
          >
            {l.text}
          </div>
        ))}
      </div>
    </div>
  );
}
