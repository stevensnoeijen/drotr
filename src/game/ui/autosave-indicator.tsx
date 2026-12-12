import { useEffect, useState, type CSSProperties } from 'react';

import {
  AUTOSAVE_SLOT,
  lastAutosaveAt,
  onAutosave,
  readSave,
  savedWhen,
} from '../campaign/save';
import type { Art } from '../data/assets';
import { Hourglass, HOURGLASS } from './hourglass';
import { Txt } from './text';

/** The hourglass's gap to the screen's corner, in pixels of the 640x480 screen. */
const MARGIN = 6;
/** How long each step of running sand shows while an autosave is written. */
export const SAND_STEP_MS = 90;

/**
 * Which step of running sand the hourglass shows `now` for an autosave
 * written at `savedAt`: 0 (all the sand on top) to HOURGLASS.steps (all of it
 * run through), or null once the sand has run, when it stands still again.
 * An hourglass that appears just after a save (the battle opening on a new
 * game's autosave) runs the rest of the way.
 */
export function sandStep(savedAt: string, now = Date.now()): number | null {
  const elapsed = now - Date.parse(savedAt);
  if (Number.isNaN(elapsed)) return null;
  const step = Math.floor(Math.max(0, elapsed) / SAND_STEP_MS);
  return step <= HOURGLASS.steps ? step : null;
}

/** What the hourglass says on hover. */
export const autosaveTip = (savedAt: string) =>
  `Autosaved ${savedWhen(savedAt)}`;

/** The time of the last autosave: of this page, else the one in slot 0. */
const lastSaved = () =>
  lastAutosaveAt() ?? readSave(AUTOSAVE_SLOT)?.savedAt ?? null;

/**
 * COUNCIL.ART's hourglass in the bottom right corner. Whenever the autosave
 * is written its sand runs through, in a moment; otherwise it stands still,
 * full, and hovering it tells when the last autosave was. With no autosave
 * at all it is not there. Only the hourglass itself takes the mouse, so the
 * battle and council under the rest of the corner stay clickable.
 *
 * In the council it sits in the 640x480 screen; over the battle, which fills
 * the window, it is `fixed` to the window's corner at the screen's `scale`.
 */
/** The hourglass is drawn smaller than the council's, so it stays out of the way. */
export const GLASS_SIZE = 0.6;

export function AutosaveIndicator({
  art,
  fixed = false,
  scale = 1,
}: {
  art: Art;
  fixed?: boolean;
  scale?: number;
}) {
  const [at, setAt] = useState(lastSaved);
  const [now, setNow] = useState(Date.now);
  const [over, setOver] = useState(false);
  useEffect(
    () =>
      onAutosave((savedAt) => {
        setAt(savedAt);
        setNow(Date.now());
      }),
    []
  );
  const step = at ? sandStep(at, now) : null;
  // While the sand runs, the next step comes after a moment.
  useEffect(() => {
    if (step === null) return;
    const t = setTimeout(() => setNow(Date.now()), SAND_STEP_MS);
    return () => clearTimeout(t);
  }, [step, now]);
  if (!at) return null;
  const tip = autosaveTip(at);
  const corner: CSSProperties = fixed
    ? {
        position: 'fixed',
        right: MARGIN * scale,
        bottom: MARGIN * scale,
        transform: `scale(${scale})`,
        transformOrigin: 'bottom right',
        zIndex: 10,
      }
    : { position: 'absolute', right: MARGIN, bottom: MARGIN };
  return (
    <div
      data-testid="autosave-indicator"
      data-state={step === null ? 'still' : 'running'}
      data-sand={step ?? 0}
      role="img"
      aria-label={tip}
      onMouseEnter={() => setOver(true)}
      onMouseLeave={() => setOver(false)}
      style={{
        ...corner,
        width: Math.round(HOURGLASS.w * GLASS_SIZE),
        height: Math.round(HOURGLASS.h * GLASS_SIZE),
      }}
    >
      <div
        style={{
          transform: `scale(${GLASS_SIZE})`,
          transformOrigin: 'top left',
          imageRendering: 'pixelated',
        }}
      >
        <Hourglass
          art={art}
          x={0}
          y={0}
          progress={(step ?? 0) / HOURGLASS.steps}
        />
      </div>
      {over && (
        <div
          data-testid="autosave-tip"
          style={{
            position: 'absolute',
            right: 0,
            bottom: Math.round(HOURGLASS.h * GLASS_SIZE) + 3,
            padding: '2px 5px 3px',
            background: '#000000c0',
            border: '1px solid #c8a050',
            borderRadius: 3,
            pointerEvents: 'none',
          }}
        >
          <Txt flow>{tip}</Txt>
        </div>
      )}
    </div>
  );
}
