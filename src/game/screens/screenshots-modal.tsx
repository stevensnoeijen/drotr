import { useCallback, useEffect, useMemo, useState } from 'react';
import { SCREENSHOT_KEPT } from '../ui/screenshot';
import {
  deleteScreenshot,
  downloadName,
  downloadPng,
  listScreenshots,
  type StoredScreenshot,
} from '../ui/screenshot-store';

/** Every picture of an F9 press, newest first: a click opens one, which can be downloaded or deleted. */
export function useScreenshots() {
  const [shots, setShots] = useState<StoredScreenshot[]>([]);
  const reload = useCallback(() => {
    void listScreenshots().then(setShots);
  }, []);
  useEffect(() => {
    reload();
    addEventListener(SCREENSHOT_KEPT, reload);
    return () => removeEventListener(SCREENSHOT_KEPT, reload);
  }, [reload]);
  return { shots, reload };
}

/** The look of the main menu: dark-red uncial lettering with a light embossed edge on parchment, edged in gold. */
const UNCIAL = "'Uncial', 'Antqua', serif";
const INK = '#4a1410';
const EMBOSS = '-1px -1px 0 #f0d0a8, 1px 1px 0 #2a060455';
const GOLD = '#c8a050';

const link = {
  cursor: 'pointer',
  fontFamily: UNCIAL,
  fontSize: 17,
  color: '#6a1410',
  textShadow: EMBOSS,
  marginLeft: 18,
} as const;

/** A thin scrollbar in the panel's colours. */
const SCROLLBAR = `
[data-testid=screenshot-grid]{scrollbar-width:thin;scrollbar-color:#6a1410 #d8b888}
[data-testid=screenshot-grid]::-webkit-scrollbar{width:8px}
[data-testid=screenshot-grid]::-webkit-scrollbar-track{background:#d8b888;border-radius:4px}
[data-testid=screenshot-grid]::-webkit-scrollbar-thumb{background:#6a1410;border-radius:4px;border:1px solid #f0d0a8}
`;

/** The screenshots kept in the browser, as a scrolling grid of thumbnails. */
export function ScreenshotsModal({
  shots,
  reload,
  onClose,
}: {
  shots: StoredScreenshot[];
  reload: () => void;
  onClose: () => void;
}) {
  const [open, setOpen] = useState<StoredScreenshot | null>(null);
  // Object URLs for the pictures on show, freed when they go.
  const urls = useMemo(
    () => new Map(shots.map((s) => [s.id, URL.createObjectURL(s.png)])),
    [shots]
  );
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      if (open) setOpen(null);
      else onClose();
    };
    addEventListener('keydown', k, true);
    return () => removeEventListener('keydown', k, true);
  }, [open, onClose]);
  const shown = open && shots.find((s) => s.id === open.id);
  return (
    <div
      onClick={onClose}
      data-testid="screenshots-modal"
      style={{
        position: 'absolute',
        inset: 0,
        background: '#0009',
        display: 'grid',
        placeItems: 'center',
        zIndex: 10,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 560,
          height: 410,
          padding: '14px 22px 12px',
          background:
            'linear-gradient(135deg, #d9b98a 0%, #c49a68 55%, #b58a58 100%)',
          border: `3px double ${GOLD}`,
          borderRadius: 4,
          boxShadow: '0 6px 24px #000, inset 0 0 40px #6a141040',
          fontFamily: UNCIAL,
          fontSize: 14,
          color: INK,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <style>{SCROLLBAR}</style>
        <div
          style={{
            fontSize: 26,
            color: '#6a1410',
            textShadow:
              '-1px -1px 0 #f0d0a8, 1px 1px 0 #2a0604, 2px 2px 2px #0008',
            marginBottom: 8,
          }}
        >
          Screenshots ({shots.length})
          <span
            style={{ fontSize: 13, marginLeft: 12, color: INK, opacity: 0.7 }}
          >
            F9 takes one
          </span>
        </div>
        {shown ? (
          <div style={{ flex: 1, minHeight: 0, textAlign: 'center' }}>
            <img
              src={urls.get(shown.id)}
              alt={shown.name}
              style={{ maxWidth: '100%', maxHeight: 300 }}
            />
            <div style={{ marginTop: 8 }}>
              {shown.name}, {new Date(shown.taken).toLocaleString()}
              <span
                style={link}
                data-testid="screenshot-download"
                onClick={() =>
                  downloadPng(downloadName(shown.taken), shown.png)
                }
              >
                Download
              </span>
              <span
                style={link}
                data-testid="screenshot-delete"
                onClick={() => {
                  setOpen(null);
                  void deleteScreenshot(shown.id).then(reload);
                }}
              >
                Delete
              </span>
            </div>
          </div>
        ) : shots.length === 0 ? (
          <div style={{ flex: 1 }}>
            Nothing yet. Press F9 in a battle, the council or a menu to keep a
            picture of the screen here.
          </div>
        ) : (
          <div
            data-testid="screenshot-grid"
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              overflowX: 'hidden',
              paddingRight: 6,
              gap: 8,
              alignContent: 'start',
            }}
          >
            {shots.map((s) => (
              <img
                key={s.id}
                src={urls.get(s.id)}
                alt={s.name}
                title={`${s.name}, ${new Date(s.taken).toLocaleString()}`}
                data-testid={`screenshot-${s.id}`}
                onClick={() => setOpen(s)}
                style={{
                  width: '100%',
                  aspectRatio: '4 / 3',
                  objectFit: 'contain',
                  background: '#000',
                  border: `2px solid ${INK}`,
                  boxShadow: '0 1px 3px #0008',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        )}
        <div style={{ textAlign: 'right', marginTop: 8 }}>
          {shown && (
            <span style={link} onClick={() => setOpen(null)}>
              Back
            </span>
          )}
          <span style={link} data-testid="screenshots-close" onClick={onClose}>
            Close
          </span>
        </div>
      </div>
    </div>
  );
}
