import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import {
  offline,
  type OfflineClient,
  type OfflineStatus as Status,
} from '~/engine/offline/offline-client';

import { FONT } from './text';

interface OfflineText {
  download: string;
  downloading: (percent: number) => string;
  ready: string;
  noRoom: string;
  notYet: string;
  unsupported: string;
  update: string;
}

/**
 * The remake wrote these, so they are not in the generated catalogs
 * (docs/STRINGS.md); a language without an entry reads English.
 */
const OFFLINE_TEXT: Record<string, OfflineText> = {
  en: {
    download: 'Download for offline play',
    downloading: (percent) => `Downloading: ${percent}% (click to cancel)`,
    ready: 'Ready to play offline',
    noRoom: 'Not available offline: no storage space left',
    notYet: 'Not available offline yet: download interrupted',
    unsupported: 'Not available offline in this browser',
    update: 'New version available: reload',
  },
  nl: {
    download: 'Download voor offline spelen',
    downloading: (percent) => `Downloaden: ${percent}% (klik om te annuleren)`,
    ready: 'Klaar om offline te spelen',
    noRoom: 'Niet offline beschikbaar: geen opslagruimte over',
    notYet: 'Nog niet offline beschikbaar: download onderbroken',
    unsupported: 'Niet offline beschikbaar in deze browser',
    update: 'Nieuwe versie beschikbaar: herladen',
  },
};

const offlineText = (lang: string | undefined) =>
  OFFLINE_TEXT[lang ?? 'en'] ?? OFFLINE_TEXT.en;

/** Rounded down, so 100% never shows before it is ready. */
const percentOf = (c: { done: number; total: number }) =>
  Math.floor((c.done / c.total) * 100);

/** What the menu says about the files for playing offline, or null for nothing. */
export function offlineLabel(
  cache: Status['cache'],
  lang: string | undefined
): string | null {
  const text = offlineText(lang);
  switch (cache.kind) {
    case 'off':
      return null;
    case 'unsupported':
      return text.unsupported;
    case 'ready':
      return text.ready;
    case 'failed':
      return cache.reason === 'quota' ? text.noRoom : text.notYet;
    case 'idle':
      return text.download;
    case 'downloading':
      return text.downloading(percentOf(cache));
  }
}

/**
 * Whether the game can be played offline or, once a newer version is
 * installed, the button that reloads into it. On the main menu it stands
 * between the language picker and the disclaimer, and looks like them.
 */
export function OfflineStatus({
  client = offline,
}: {
  client?: OfflineClient;
}) {
  const { cache, updateReady } = useSyncExternalStore(
    client.subscribe,
    client.getStatus
  );
  const lang = useTranslation().i18n.resolvedLanguage;
  const label = updateReady
    ? offlineText(lang).update
    : offlineLabel(cache, lang);
  if (!label) return null;
  const action = updateReady
    ? client.applyUpdate
    : cache.kind === 'idle'
      ? client.download
      : cache.kind === 'downloading'
        ? client.cancel
        : undefined;
  // The download button fills with colour as the files come in.
  const fill =
    !updateReady && cache.kind === 'downloading' ? percentOf(cache) : 0;
  return (
    <div
      role={action ? 'button' : 'status'}
      data-testid={
        updateReady
          ? 'update-ready'
          : cache.kind === 'idle'
            ? 'offline-download'
            : cache.kind === 'downloading'
              ? 'offline-cancel'
              : 'offline-status'
      }
      onClick={action}
      style={{
        position: 'absolute',
        left: 245,
        top: 418,
        fontFamily: FONT,
        fontSize: 9,
        lineHeight: '12px',
        padding: '1px 5px',
        color: updateReady ? '#ffe6a0' : '#c8a050',
        background: `linear-gradient(to right, #8a6a2cc0 ${fill}%, #000000c0 ${fill}%)`,
        border: '1px solid #c8a050',
        borderRadius: 3,
        whiteSpace: 'nowrap',
        // The status sits beside the Exit item, clear of it, and must not take its clicks.
        ...(action ? { cursor: 'pointer' } : { pointerEvents: 'none' }),
      }}
    >
      {label}
    </div>
  );
}
