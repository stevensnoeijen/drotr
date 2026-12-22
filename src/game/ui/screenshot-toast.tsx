import { useEffect, useState } from 'react';
import { SCREENSHOT_KEPT } from './screenshot';
import { FONT } from './text';

/** How long the note stays, in ms. */
const SHOWN_MS = 2000;

/** A small note in the window's top-right corner each time a screenshot has been kept. */
export function ScreenshotToast() {
  // Counts the pictures kept, so a second press starts the note afresh.
  const [kept, setKept] = useState(0);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const on = () => {
      setKept((n) => n + 1);
      setVisible(true);
    };
    addEventListener(SCREENSHOT_KEPT, on);
    return () => removeEventListener(SCREENSHOT_KEPT, on);
  }, []);
  useEffect(() => {
    if (!kept) return;
    const t = setTimeout(() => setVisible(false), SHOWN_MS);
    return () => clearTimeout(t);
  }, [kept]);
  if (!visible) return null;
  return (
    <div
      role="status"
      data-testid="screenshot-toast"
      style={{
        position: 'fixed',
        top: 10,
        right: 10,
        zIndex: 50,
        padding: '5px 12px',
        fontFamily: FONT,
        fontSize: 13,
        color: '#ffe6a0',
        background: '#000000d0',
        border: '1px solid #c8a050',
        borderRadius: 3,
        pointerEvents: 'none',
      }}
    >
      Screenshot saved
    </div>
  );
}
