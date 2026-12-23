import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LanguagePicker } from '../ui/language-picker';
import type { Art } from '../data/assets';
import { ArtImage } from '../ui/art-image';
import { INK, Txt } from '../ui/text';
import { ACCOUNTS, accountsLines } from './council';
import { useWindowSize } from './screen-scale';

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

/** Share of the window's width the scroll takes at most. */
const SCROLL_WIDTH = 0.92;

/**
 * Asks the player to turn the device: the council's "Accounts" scroll, drawn
 * sharp at the window's width over the dimmed main menu.
 */
export function RotateCard({ art }: { art: Art }) {
  const [fullscreen] = useState(canFullscreen);
  const text = rotateText(useTranslation().i18n.resolvedLanguage);
  const { w, h } = useWindowSize();
  const t = ACCOUNTS.text;
  const scale = Math.min(
    (w * SCROLL_WIDTH) / ACCOUNTS.src.w,
    (h * 0.9) / ACCOUNTS.src.h
  );
  const lines = accountsLines({ title: text.title, lines: [text.body] }, t.w);
  const go = fullscreen ? () => void enterFullscreen() : undefined;
  return (
    <div
      data-testid="rotate-card"
      role="alertdialog"
      aria-label={text.title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: '#0007',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: ACCOUNTS.src.w,
          height: ACCOUNTS.src.h,
          marginLeft: -ACCOUNTS.src.w / 2,
          marginTop: -ACCOUNTS.src.h / 2,
          transform: `scale(${scale})`,
          userSelect: 'none',
        }}
      >
        <ArtImage art={art} sheet="council" src={ACCOUNTS.src} />
        <ArtImage
          art={art}
          sheet="council"
          src={ACCOUNTS.picture.src}
          x={ACCOUNTS.picture.x}
          y={ACCOUNTS.picture.y}
        />
        {lines.map((l, i) => (
          <Txt key={i} x={t.x} y={t.y + i * t.lineHeight} color={INK}>
            {l}
          </Txt>
        ))}
        {go && (
          <>
            <Txt
              x={t.x}
              y={t.y + (lines.length + 1) * t.lineHeight}
              color={INK}
              onClick={go}
              style={{ cursor: 'pointer', textDecoration: 'underline' }}
            >
              {text.button}
            </Txt>
            <div
              data-testid="rotate-fullscreen"
              onClick={go}
              style={{
                position: 'absolute',
                left: ACCOUNTS.next.x,
                top: ACCOUNTS.next.y,
                width: ACCOUNTS.next.w,
                height: ACCOUNTS.next.h,
                cursor: 'pointer',
              }}
            />
          </>
        )}
      </div>
      {/* the scroll covers the menu's own picker, so it brings one */}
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
