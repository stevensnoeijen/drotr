import { useEffect, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import {
  AUTOSAVE_SLOT,
  listSaves,
  nextFreeSlot,
  writeSave,
  type SaveInfo,
} from '../campaign/save';
import type { GameState } from '../campaign/state';
import { menuLayout, type ButtonArt } from '../data/menu-layout';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import { CELL, textStyle, Txt } from '../ui/text';
import type { TestScenario } from '../scenarios/test-scenarios';

const button = (b: ButtonArt) => ({
  normal: rect(...b.normal),
  hover: rect(...b.hover),
});

/** "14:05" for a save from today, else its date ("11 Dec"), in the player's own time zone. */
export const savedWhen = (savedAt: string, now = new Date()) => {
  const d = new Date(savedAt);
  if (Number.isNaN(d.getTime())) return '';
  return d.toDateString() === now.toDateString()
    ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    : `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`;
};

/** A slot's line on the panel: the autosave in slot 0 says so, with when it was made. */
export const slotLabel = (s: SaveInfo | null, slot: number, now?: Date) =>
  !s
    ? ''
    : String(slot) === AUTOSAVE_SLOT
      ? `Autosave ${savedWhen(s.savedAt, now)}: ${s.name}`
      : s.name;

/**
 * Load / Save panel (FUN_00420230 cases 3 and 4): its MENU.ART panel from `menu-layout.json`, 8 slots at (0x163, 0x4f + 41*i).
 * Slot 0 is the autosave: it loads like any other slot, and the Save panel cannot write over it.
 */
export function LoadSave({
  art,
  go,
  mode,
  game,
  onLoad,
  onScenario,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  mode: 'load' | 'save';
  game: GameState | null;
  onLoad: (s: GameState) => void;
  /** Starts a test scenario; the entry that lists them shows only where the test scenarios are on. */
  onScenario?: (s: TestScenario) => void;
}) {
  const close = () => go('menu');
  const [saves, setSaves] = useState(listSaves);
  const [sel, setSel] = useState(() =>
    mode === 'save' ? nextFreeSlot(saves) : 0
  );
  const layout = menuLayout().loadSave;
  const [scenarios, setScenarios] = useState(false);
  // Loaded on demand: the production build does not contain the scenarios.
  const [list, setList] = useState<readonly TestScenario[]>([]);
  useEffect(() => {
    if (import.meta.env.VITE_TEST_SCENARIOS === 'true') {
      void import('../scenarios/test-scenarios').then((m) =>
        setList(m.TEST_SCENARIOS)
      );
    }
  }, []);
  const [name, setName] = useState(
    () => saves[sel]?.name ?? (game ? `Week ${game.week}, ${game.year}` : '')
  );
  const readOnly = (i: number) =>
    mode === 'save' && String(i) === AUTOSAVE_SLOT;
  const ok = () => {
    if (mode === 'save') {
      if (
        game &&
        !readOnly(sel) &&
        writeSave(String(sel), name || `Week ${game.week}, ${game.year}`, game)
      ) {
        setSaves(listSaves());
        close();
      }
    } else {
      const s = saves[sel];
      if (s) onLoad(s.state);
    }
  };
  return (
    <>
      <ArtImage art={art} sheet="menu" src={rect(...layout.panel)} />
      {mode === 'save' && (
        <ArtImage
          art={art}
          sheet="menu"
          src={rect(...layout.saveTitle)}
          x={0x55}
          y={0x35}
        />
      )}
      {saves.map((s, i) => (
        <div
          key={i}
          onClick={() => {
            if (readOnly(i)) return;
            setSel(i);
            if (mode === 'save')
              setName(
                s?.name ?? (game ? `Week ${game.week}, ${game.year}` : '')
              );
          }}
          onDoubleClick={() => !readOnly(i) && ok()}
          data-testid={`slot-${i}`}
          aria-disabled={readOnly(i) || undefined}
          style={{
            position: 'absolute',
            left: 0x15a,
            top: 0x4b + 41 * i,
            width: 214,
            height: 30,
            cursor: readOnly(i) ? 'default' : 'pointer',
            outline: sel === i ? '2px solid #e8c060' : undefined,
            borderRadius: 4,
          }}
        >
          {mode === 'save' && sel === i ? (
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && ok()}
              maxLength={24}
              style={{
                position: 'absolute',
                left: 9,
                top: 4,
                width: 190,
                height: 15,
                padding: 0,
                background: 'transparent',
                border: 0,
                outline: 0,
                ...textStyle(),
              }}
            />
          ) : (
            // The autosave's longer line is in the EXE's small font, centred on the normal one.
            <Txt
              x={0x163 - 0x15a}
              y={0x4f - 0x4b + (i === 0 ? 1 : 0)}
              w={190}
              cell={i === 0 ? CELL.small : CELL.normal}
            >
              {slotLabel(s, i)}
            </Txt>
          )}
        </div>
      ))}
      {import.meta.env.VITE_TEST_SCENARIOS === 'true' &&
        mode === 'load' &&
        onScenario &&
        list.length > 0 && (
          <>
            <TestEntry
              x={0x5f}
              y={0x150}
              id="test-scenarios"
              underline
              onClick={() => setScenarios((v) => !v)}
            >
              Test scenarios
            </TestEntry>
            {scenarios &&
              list.map((s, i) => (
                <TestEntry
                  key={s.id}
                  x={0x5f + 10}
                  y={0x150 + 20 * (i + 1)}
                  id={`scenario-${s.id}`}
                  onClick={() => onScenario(s)}
                >
                  {s.name}
                </TestEntry>
              ))}
          </>
        )}
      <ArtButton
        art={art}
        sheet="menu"
        x={0x5f}
        y={0xab}
        {...button(layout.ok)}
        onClick={ok}
        disabled={mode === 'load' ? !saves[sel] : !game}
      />
      <ArtButton
        art={art}
        sheet="menu"
        x={0x5f}
        y={0xf9}
        {...button(layout.cancel)}
        onClick={close}
      />
    </>
  );
}

/** A clickable line of text on the Load screen with a test id (the text itself is drawn on a canvas). */
function TestEntry({
  x,
  y,
  id,
  underline,
  onClick,
  children,
}: {
  x: number;
  y: number;
  id: string;
  underline?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <div
      data-testid={id}
      role="button"
      aria-label={children}
      onClick={onClick}
      style={{ position: 'absolute', left: x, top: y, width: 200, height: 16 }}
    >
      <Txt style={underline ? { textDecoration: 'underline' } : undefined}>
        {children}
      </Txt>
    </div>
  );
}
