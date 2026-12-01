import { useState } from 'react';
import type { Screen } from './screen';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import type { GameState } from '../campaign/state';
import { LoadSave } from './load-save';
import { Options } from './options';
import { textStyle } from '../ui/text';

/**
 * Esc menu in council and battle ("Back to the menu - ESC", help text 0x46da44): continue, options, save, load or leave
 * for the main menu without losing the campaign (it is autosaved every week).
 */
export function GameMenu({
  art,
  gd,
  go,
  game,
  settings,
  onSettings,
  onLoad,
  onClose,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  game: GameState;
  settings: number[];
  onSettings: (v: number[]) => void;
  onLoad: (s: GameState) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<'menu' | 'options' | 'save' | 'load'>(
    'menu'
  );
  if (view === 'options')
    return (
      <Options
        art={art}
        gd={gd}
        go={go}
        settings={settings}
        onChange={onSettings}
        onDone={() => setView('menu')}
      />
    );
  if (view === 'save' || view === 'load')
    return (
      <LoadSave
        art={art}
        gd={gd}
        go={go}
        mode={view}
        game={game}
        onLoad={onLoad}
        onDone={() => setView('menu')}
      />
    );
  const items: [string, () => void][] = [
    ['Continue', onClose],
    ['Options', () => setView('options')],
    ['Save game', () => setView('save')],
    ['Load game', () => setView('load')],
    ['Main menu', () => go('menu')],
  ];
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: '#000a',
        display: 'grid',
        placeItems: 'center',
      }}
      onClick={onClose}
      data-testid="game-menu"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 220,
          padding: '14px 0',
          background: '#4a3624',
          border: '2px solid #c8a050',
          boxShadow: '0 6px 24px #000',
          textAlign: 'center',
        }}
      >
        {items.map(([label, act]) => (
          <div
            key={label}
            onClick={act}
            data-testid={`game-menu-${label}`}
            style={{
              ...textStyle(),
              fontSize: 18,
              lineHeight: '30px',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.color = '#f0d890')}
            onMouseLeave={(e) => (e.currentTarget.style.color = '#fff')}
          >
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}
