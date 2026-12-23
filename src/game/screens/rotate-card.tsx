import { useState } from 'react';

import { FONT } from '../ui/text';

/** Whether this browser can go full screen (iPhone Safari cannot). */
const canFullscreen = () =>
  typeof document !== 'undefined' &&
  !!document.documentElement.requestFullscreen;

/** Full screen, then the landscape lock where the browser allows one. */
export async function enterFullscreen(): Promise<void> {
  try {
    await document.documentElement.requestFullscreen();
    await screen.orientation.lock('landscape');
  } catch {
    // Refused, or no orientation lock here: turning the device still works.
  }
}

/** Asks the player to turn the device: a parchment card on black over the screens. */
export function RotateCard() {
  const [fullscreen] = useState(canFullscreen);
  return (
    <div
      data-testid="rotate-card"
      role="alertdialog"
      aria-label="Turn thy device"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        display: 'grid',
        placeItems: 'center',
        background: '#000',
        padding: 24,
        fontFamily: FONT,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 320,
          boxSizing: 'border-box',
          padding: '28px 20px',
          textAlign: 'center',
          color: '#2a1a08',
          background: 'linear-gradient(#e6d3a3, #cdb27a)',
          border: '4px double #5a3a14',
          boxShadow: '0 0 0 2px #000, 0 6px 24px #000',
        }}
      >
        <div
          aria-hidden
          style={{
            width: 28,
            height: 48,
            margin: '0 auto',
            boxSizing: 'border-box',
            border: '4px solid #2a1a08',
            borderRadius: 6,
            transform: 'rotate(90deg)',
          }}
        />
        <h1 style={{ margin: '16px 0 8px', fontSize: 26 }}>Turn thy device</h1>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.35 }}>
          The castle is best defended sideways. Rotate thy device to play.
        </p>
        {fullscreen && (
          <button
            type="button"
            onClick={() => void enterFullscreen()}
            style={{
              marginTop: 20,
              padding: '10px 18px',
              font: 'inherit',
              fontSize: 16,
              color: '#f3e6c4',
              background: '#5a3a14',
              border: '2px solid #2a1a08',
              cursor: 'pointer',
            }}
          >
            Enter full screen
          </button>
        )}
      </div>
    </div>
  );
}
