import { useEffect, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import {
  canFullscreen,
  enterFullscreen,
  rotateText,
} from '../screens/rotate-card';

/** Whether the main input is a finger (a phone or tablet). */
const isTouchDevice = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

const isFullscreen = () =>
  typeof document !== 'undefined' && !!document.fullscreenElement;

/**
 * Remake chrome for phones and tablets: enters full screen, so the browser's
 * bars stop eating the screen. Hidden on desktop, where the browser cannot go
 * full screen, and while already full screen.
 */
export function FullscreenButton({ style }: { style?: CSSProperties }) {
  const [available] = useState(() => isTouchDevice() && canFullscreen());
  const [full, setFull] = useState(isFullscreen);
  const text = rotateText(useTranslation().i18n.resolvedLanguage);
  useEffect(() => {
    const on = () => setFull(isFullscreen());
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  if (!available || full) return null;
  return (
    <button
      type="button"
      data-testid="fullscreen-button"
      aria-label={text.button}
      title={text.button}
      onClick={() => void enterFullscreen()}
      style={{
        display: 'grid',
        placeItems: 'center',
        width: 18,
        height: 18,
        padding: 0,
        color: '#ffe6a0',
        background: '#000000c0',
        border: '1px solid #c8a050',
        borderRadius: 3,
        cursor: 'pointer',
        ...style,
      }}
    >
      {/* four corners, the usual full screen sign */}
      <svg
        aria-hidden
        width="60%"
        height="60%"
        viewBox="0 0 8 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      >
        <path d="M0.5 3V0.5H3M5 0.5H7.5V3M7.5 5V7.5H5M3 7.5H0.5V5" />
      </svg>
    </button>
  );
}
