import { useCallback, useEffect, useMemo, useState } from 'react';
import { SCREENSHOT_KEPT } from '../ui/screenshot';
import {
  deleteScreenshot,
  downloadPng,
  listScreenshots,
  type StoredScreenshot,
} from '../ui/screenshot-store';
import { FONT } from '../ui/text';

/** Every picture of an F12 press, newest first: a click opens one, which can be downloaded or deleted. */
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

const link = {
  cursor: 'pointer',
  color: '#f0d890',
  fontSize: 15,
  marginLeft: 14,
} as const;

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
        background: '#000a',
        display: 'grid',
        placeItems: 'center',
        zIndex: 10,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 540,
          height: 400,
          padding: '14px 18px',
          background: '#4a3624',
          border: '2px solid #c8a050',
          boxShadow: '0 6px 24px #000',
          fontFamily: FONT,
          fontSize: 13,
          color: '#f4e8d0',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div style={{ fontSize: 18, color: '#f0d890', marginBottom: 8 }}>
          Screenshots ({shots.length})
          <span style={{ fontSize: 11, marginLeft: 10, color: '#c8a050' }}>
            F12 takes one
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
                onClick={() => downloadPng(shown.name, shown.png)}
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
            Nothing yet. Press F12 in a battle, the council or a menu to keep a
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
              gridTemplateColumns: 'repeat(3, 1fr)',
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
                  objectFit: 'cover',
                  border: '1px solid #c8a050',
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
