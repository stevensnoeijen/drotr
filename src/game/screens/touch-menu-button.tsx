import { FONT } from '../ui/text';
import { useTouchSeen } from '../ui/touch-seen';

/** A small Menu button in the top right corner for players without an Esc key: only there once a finger was used. */
export function TouchMenuButton({ onClick }: { onClick: () => void }) {
  if (!useTouchSeen()) return null;
  return (
    <button
      type="button"
      data-testid="touch-menu"
      onClick={onClick}
      style={{
        position: 'absolute',
        // Clear of a phone's notch and rounded corners.
        top: 'max(8px, env(safe-area-inset-top))',
        right: 'max(8px, env(safe-area-inset-right))',
        minWidth: 64,
        minHeight: 44,
        padding: '0 12px',
        fontFamily: FONT,
        fontSize: 18,
        color: '#f3e6c4',
        background: '#5a3a14d0',
        border: '2px solid #2a1a08',
        cursor: 'pointer',
        touchAction: 'manipulation',
      }}
    >
      Menu
    </button>
  );
}
