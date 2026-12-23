import { useEffect, useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import {
  AUTOSAVE_SLOT,
  isAutosave,
  listSaves,
  nextFreeSlot,
  savedWhen,
  writeSave,
  type SaveInfo,
} from '../campaign/save';
import type { GameState } from '../campaign/state';
import { menuLayout, type ButtonArt } from '../data/menu-layout';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import { CELL, textStyle, Txt } from '../ui/text';
import type { TestScenario } from '../scenarios/test-scenarios';
import { audio, SFX } from '../audio/sounds';
import { moveOf, REPEAT_MS, stepDown, stepUp } from './menu-keys';
import { usePanelKeys } from './use-panel-keys';

const button = (b: ButtonArt) => ({
  normal: rect(...b.normal),
  hover: rect(...b.hover),
});

/**
 * A slot's line on the panel: the autosave says so, with when it was made.
 * An empty slot 0 kept for the autosave (the option on) says that too.
 */
export const slotLabel = (s: SaveInfo | null, slot: number, autosave = true) =>
  !s
    ? autosave && String(slot) === AUTOSAVE_SLOT
      ? 'Kept for the autosave'
      : ''
    : isAutosave(s)
      ? `Autosave ${savedWhen(s.savedAt)}: ${s.name}`
      : s.name;

/** What the autosave's slot says on hover in the Save panel. */
export const BLOCKED_TIP =
  'Kept for the autosave: turn Autosave off in Options to save here';

/**
 * Load / Save panel (FUN_00420230 cases 3 and 4): its MENU.ART panel from `menu-layout.json`, 8 slots at (0x163, 0x4f + 41*i).
 * Slot 0 is the autosave: it loads like any other slot, and with the Autosave option on the Save panel cannot
 * write over it. With the option off it takes manual saves like the other slots.
 */
export function LoadSave({
  art,
  go,
  mode,
  game,
  onLoad,
  onSaved,
  onScenario,
  autosave = true,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  mode: 'load' | 'save';
  game: GameState | null;
  onLoad: (s: GameState) => void;
  /** The game was written to a save slot. */
  onSaved?: () => void;
  /** Starts a test scenario; the entry that lists them shows only where the test scenarios are on. */
  onScenario?: (s: TestScenario) => void;
  /** The Autosave option: on, slot 0 is kept for the autosave and the Save panel skips it. */
  autosave?: boolean;
}) {
  const close = () => go('menu');
  const [saves, setSaves] = useState(listSaves);
  const [hover, setHover] = useState<number | null>(null);
  const [sel, setSel] = useState(() =>
    mode === 'save' ? nextFreeSlot(saves, !autosave) : 0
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
    mode === 'save' && autosave && String(i) === AUTOSAVE_SLOT;
  /** The autosave's longer line, and the line keeping slot 0 for it, are in the small font. */
  const small = (i: number) =>
    i === 0 && (saves[0] ? isAutosave(saves[0]) : autosave);
  const ok = () => {
    if (mode === 'save') {
      if (
        game &&
        !readOnly(sel) &&
        writeSave(
          String(sel),
          name || `Week ${game.week}, ${game.year}`,
          game,
          localStorage,
          true
        )
      ) {
        setSaves(listSaves());
        onSaved?.();
        close();
      }
    } else {
      const s = saves[sel];
      if (s) onLoad(s.state);
    }
  };
  /** Selects a slot; a Save panel puts that slot's name in the field. Moving makes the slot click (0x29). */
  const choose = (i: number) => {
    if (readOnly(i)) return;
    if (i !== sel) audio.play(SFX.councilButton);
    setSel(i);
    if (mode === 'save')
      setName(
        saves[i]?.name ?? (game ? `Week ${game.week}, ${game.year}` : '')
      );
  };
  // The keys: Enter is OK and Esc Cancel for the whole panel; Up, Down and Tab (with Shift up) step the slot, and
  // on Load Home, End and 1..8 pick one (FUN_0041f1c0, FUN_0041f570). On Save those keys are the name field's.
  const lastStep = useRef(0);
  usePanelKeys({
    ok,
    cancel: close,
    other: (e) => {
      const move = moveOf(e);
      const selectable = (i: number) => !readOnly(i);
      if (move === 'up' || move === 'down') {
        e.preventDefault();
        const now = performance.now();
        if (e.repeat && now - lastStep.current < REPEAT_MS) return;
        lastStep.current = now;
        choose(
          move === 'up' ? stepUp(sel, selectable) : stepDown(sel, 8, selectable)
        );
      } else if (mode === 'load' && !e.repeat) {
        const digit = /^[1-8]$/.test(e.key) ? +e.key - 1 : -1;
        if (move === 'first') choose(0);
        else if (move === 'last') choose(7);
        else if (digit >= 0) choose(digit);
        else return;
        e.preventDefault();
      }
    },
  });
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
          onClick={() => choose(i)}
          onDoubleClick={() => !readOnly(i) && ok()}
          data-testid={`slot-${i}`}
          aria-disabled={readOnly(i) || undefined}
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(null)}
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
              y={0x4f - 0x4b + (small(i) ? 1 : 0)}
              w={190}
              cell={small(i) ? CELL.small : CELL.normal}
            >
              {slotLabel(s, i, autosave)}
            </Txt>
          )}
          {readOnly(i) && hover === i && (
            // Like the autosave hourglass's tip: why the Save panel skips this slot. It wraps within the slot's
            // width in the small font, as the slot is near the screen's right edge.
            <div
              data-testid="blocked-tip"
              style={{
                position: 'absolute',
                left: 0,
                top: 32,
                zIndex: 1,
                padding: '2px 5px 3px',
                background: '#000000c0',
                border: '1px solid #c8a050',
                borderRadius: 3,
                pointerEvents: 'none',
              }}
            >
              <Txt flow wrap w={204} cell={CELL.small}>
                {BLOCKED_TIP}
              </Txt>
            </div>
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
