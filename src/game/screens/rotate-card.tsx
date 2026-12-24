import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LanguagePicker } from '../ui/language-picker';
import { FONT } from '../ui/text';

/**
 * The card's text. The remake wrote it, so it is not in the generated
 * catalogs (docs/STRINGS.md); a language without an entry reads English.
 */
export const ROTATE_TEXT: Record<
  string,
  { title: string; body: string; button: string }
> = {
  en: {
    title: 'Turn thy device',
    body: 'The castle is best defended sideways. Rotate thy device to play.',
    button: 'Enter full screen',
  },
  nl: {
    title: 'Draai uw toestel',
    body: 'Het kasteel verdedigt zich het best zijwaarts. Draai uw toestel om te spelen.',
    button: 'Volledig scherm',
  },
};
export const rotateText = (lang: string | undefined) =>
  ROTATE_TEXT[lang ?? 'en'] ?? ROTATE_TEXT.en;

/** Whether this browser can go full screen (iPhone Safari cannot). */
export const canFullscreen = () =>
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
  const text = rotateText(useTranslation().i18n.resolvedLanguage);
  return (
    <div
      data-testid="rotate-card"
      role="alertdialog"
      aria-label={text.title}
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
        <h1 style={{ margin: '16px 0 8px', fontSize: 26 }}>{text.title}</h1>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.35 }}>{text.body}</p>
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
            {text.button}
          </button>
        )}
      </div>
      {/* the card covers the menu's own picker, so it brings one */}
      <LanguagePicker
        style={{
          position: 'fixed',
          left: 12,
          bottom: 12,
          zIndex: 1001,
          transform: 'scale(1.6)',
          transformOrigin: 'left bottom',
        }}
      />
    </div>
  );
}
