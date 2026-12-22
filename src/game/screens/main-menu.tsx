import { testScenariosEnabled } from '../scenarios/enabled';
import { useEffect, useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import { hasAnySave } from '../campaign/save';
import { ArtImage } from '../ui/art-image';
import { audio, SFX } from '../audio/sounds';
import { FONT } from '../ui/text';
import { ScreenshotsModal, useScreenshots } from './screenshots-modal';
import { LanguagePicker } from '../ui/language-picker';
import { menuLayout } from '../data/menu-layout';
import {
  MENU_LETTERS,
  moveOf,
  noModifier,
  REPEAT_MS,
  stepDown,
  stepUp,
  typing,
} from './menu-keys';

/** Main menu (FUN_00420230 case 0): MENU.ART background, and each item's hover, pressed and disabled image from `menu-layout.json`. */
export function MainMenu({
  art,
  go,
  hasGame,
  canSave,
  onNew,
  onContinue,
}: {
  art: Art;
  go: (s: Screen) => void;
  /** A game exists (maybe only from the autosave): Continue and New game ask which. */
  hasGame: boolean;
  /** The Save item is enabled (`canSaveGame`). */
  canSave: boolean;
  onNew: () => void;
  onContinue: () => void;
}) {
  // The selected item, which the EXE always draws highlighted (FUN_00420230 case 0); the mouse over an item, or
  // the keys, select it.
  const [sel, setSel] = useState(0);
  const [pressed, setPressed] = useState(-1);
  const [engage, setEngage] = useState(false);
  const [about, setAbout] = useState(false);
  const [gallery, setGallery] = useState(false);
  const screenshots = useScreenshots();
  // The Load screen also holds the test scenarios, so it opens without saves when they are on.
  const canLoad = hasAnySave() || testScenariosEnabled();
  const actions: (() => void)[] = [
    () => (hasGame ? setEngage(true) : onNew()),
    () => go('load'),
    () => go('save'),
    () => go('intro'),
    () => go('options'),
    () => go('credits'),
    () => {
      if (confirm('Leave Dracula?')) location.assign('about:blank');
    },
  ];
  const items = menuLayout().items;
  const enabled = (i: number) => (i === 1 ? canLoad : i === 2 ? canSave : true);
  const activate = (i: number) => {
    if (!enabled(i) || engage) return;
    audio.play(i === 6 ? SFX.menuBack : SFX.menuClick);
    actions[i]();
  };
  // The keys (FUN_0041e610): arrows, Tab, Home and End move the selection, E L S I O C X select an item by its
  // letter, Esc selects Exit, and Space or Enter does what the selected item says. Nothing here opens an item by
  // itself: a letter only selects it.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  const lastStep = useRef(0);
  const onKey = (e: KeyboardEvent) => {
    if (engage || about || gallery || !noModifier(e) || typing(e)) return;
    const select = (to: number, sound: number) => {
      if (to === sel || !enabled(to)) return;
      audio.play(sound);
      setSel(to);
    };
    const move = moveOf(e);
    if (move === 'up' || move === 'down') {
      e.preventDefault();
      // A held key steps on every 200 ms, as the EXE's does.
      const now = performance.now();
      if (e.repeat && now - lastStep.current < REPEAT_MS) return;
      lastStep.current = now;
      // The Up and Down steps have the sounds of "Continue" and "New game" (0x3a, 0x3b).
      if (move === 'up') select(stepUp(sel, enabled), SFX.continueGame);
      else select(stepDown(sel, items.length, enabled), SFX.newGame);
      return;
    }
    if (e.repeat) return;
    if (move) {
      e.preventDefault();
      select(move === 'first' ? 0 : items.length - 1, SFX.menuBack);
      return;
    }
    const letter = MENU_LETTERS.indexOf(e.key.toLowerCase() as never);
    if (letter >= 0) select(letter, SFX.menuBack);
    else if (e.key === 'Escape') select(6, SFX.menuBack);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      activate(sel);
    }
  };
  useEffect(() => {
    keys.current = onKey;
  });
  useEffect(() => {
    const k = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  return (
    <>
      <ArtImage art={art} sheet="menu" src={rect(0, 0, 640, 480)} />
      {items.map((m, i) => {
        // FUN_0041e610 picks the item by horizontal band (no dead gaps between items); the image rects only say what to draw.
        const top =
          i === 0
            ? m.y - 6
            : (items[i - 1].y +
                items[i - 1].hover[3] -
                items[i - 1].hover[1] +
                m.y) /
              2;
        const next = items[i + 1];
        const bottom = next
          ? (m.y + m.hover[3] - m.hover[1] + next.y) / 2
          : m.y + m.hover[3] - m.hover[1] + 6;
        const src =
          !enabled(i) && m.disabled
            ? rect(...m.disabled)
            : pressed === i
              ? rect(...m.pressed)
              : rect(...m.hover);
        // The hit band spans the EXE's 90..290, or the item's image where an edition draws it wider.
        const left = Math.min(90, m.x);
        const right = Math.max(290, m.x + m.hover[2] - m.hover[0]);
        return (
          <div key={i}>
            {(sel === i || !enabled(i)) && (
              <ArtImage
                art={art}
                sheet="menu"
                src={src}
                x={m.x}
                y={m.y}
                style={{ pointerEvents: 'none' }}
              />
            )}
            <div
              data-testid={`menu-${i}`}
              aria-disabled={!enabled(i)}
              onMouseEnter={() => {
                if (!enabled(i) || i === sel) return;
                setSel(i);
                audio.play(SFX.menuHover);
              }}
              onMouseLeave={() => setPressed(-1)}
              onMouseDown={() => enabled(i) && setPressed(i)}
              onMouseUp={() => setPressed(-1)}
              onClick={() => activate(i)}
              style={{
                position: 'absolute',
                left,
                top,
                width: right - left,
                height: bottom - top,
                cursor: enabled(i) ? 'pointer' : 'default',
              }}
            />
          </div>
        );
      })}
      {/* "Remake" under the DRACULA logo, in the menu's dark-red uncial lettering with its light embossed edge */}
      <div
        data-testid="remake-title"
        style={{
          position: 'absolute',
          right: 640 - 345,
          top: 127,
          fontFamily: "'Uncial', 'Antqua', serif",
          fontSize: 21,
          letterSpacing: 1,
          color: '#6a1410',
          textShadow:
            '-1px -1px 0 #f0d0a8, 1px 1px 0 #2a0604, 2px 2px 2px #0008',
          pointerEvents: 'none',
          transform: 'rotate(-3deg)',
          transformOrigin: 'right center',
        }}
      >
        Remake
      </div>
      {/* under the background's "(c) 1997 ComputerHouse GBG AB", which ends at about (617, 438) */}
      <div
        data-testid="disclaimer"
        onClick={() => setAbout(true)}
        title="About this remake"
        style={{
          position: 'absolute',
          right: 640 - 617,
          top: 441,
          fontFamily: FONT,
          fontSize: 9,
          lineHeight: '12px',
          padding: '1px 5px',
          color: '#ffe6a0',
          background: '#000000c0',
          border: '1px solid #c8a050',
          borderRadius: 3,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        Fan-made remake, not affiliated with the rights holders
      </div>
      {/* which build this is, for screenshots and bug reports; in the screen's bottom-right corner */}
      <div
        data-testid="build-info"
        style={{
          position: 'absolute',
          right: 4,
          top: 467,
          fontFamily: FONT,
          fontSize: 9,
          lineHeight: '12px',
          color: '#c8a050',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
        }}
      >
        {`${__BUILD_GIT_HASH__} · ${__BUILD_TIME__}`}
      </div>
      {/* the language of the game's text, opposite the disclaimer */}
      <LanguagePicker style={{ position: 'absolute', left: 23, top: 441 }} />
      {/* the screenshots F12 kept; above the language picker */}
      <div
        data-testid="screenshots-open"
        onClick={() => setGallery(true)}
        style={{
          position: 'absolute',
          left: 23,
          top: 421,
          fontFamily: FONT,
          fontSize: 9,
          lineHeight: '12px',
          padding: '1px 5px',
          color: '#ffe6a0',
          background: '#000000c0',
          border: '1px solid #c8a050',
          borderRadius: 3,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        {`Screenshots (${screenshots.shots.length})`}
      </div>
      {gallery && (
        <ScreenshotsModal
          shots={screenshots.shots}
          reload={screenshots.reload}
          onClose={() => setGallery(false)}
        />
      )}
      {about && <Disclaimer onClose={() => setAbout(false)} />}
      {engage && (
        <EngageDialog
          art={art}
          onPick={(c) => {
            setEngage(false);
            // Cancel puts the selection back on the first item (FUN_00420ab0(0, 1)).
            if (c === 2) setSel(0);
            audio.play([SFX.continueGame, SFX.newGame, SFX.menuBack][c]);
            if (c === 0) onContinue();
            if (c === 1) onNew();
          }}
        />
      )}
    </>
  );
}

/** Continue / New game / Cancel dialog (FUN_00420230): its panel centred at ((640-w)/2, (480-154)/2), each choice's hover image at its offset (`menu-layout.json`). */
function EngageDialog({
  art,
  onPick,
}: {
  art: Art;
  onPick: (choice: number) => void;
}) {
  // The selected choice, drawn highlighted (FUN_00420230 case 5); it starts on Continue.
  const [sel, setSel] = useState(0);
  const { panel, choices } = menuLayout().engage;
  // The keys (FUN_0041fe40): arrows and Tab step, Home and End go to the ends, Esc is Cancel, Space and Enter pick.
  const keys = useRef<(e: KeyboardEvent) => void>(() => undefined);
  const lastStep = useRef(0);
  const onKey = (e: KeyboardEvent) => {
    if (!noModifier(e)) return;
    const move = moveOf(e);
    const last = choices.length - 1;
    if (move === 'up' || move === 'down') {
      e.preventDefault();
      const now = performance.now();
      if (e.repeat && now - lastStep.current < REPEAT_MS) return;
      lastStep.current = now;
      const to = move === 'up' ? stepUp(sel) : stepDown(sel, choices.length);
      if (to !== sel) {
        audio.play(SFX.menuHover);
        setSel(to);
      }
    } else if (e.repeat) return;
    else if (move) {
      e.preventDefault();
      const to = move === 'first' ? 0 : last;
      if (to !== sel) {
        audio.play(SFX.menuBack);
        setSel(to);
      }
    } else if (e.key === 'Escape') onPick(last);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onPick(sel);
    }
  };
  useEffect(() => {
    keys.current = onKey;
  });
  useEffect(() => {
    const k = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  const X = Math.trunc((640 - (panel[2] - panel[0])) / 2),
    Y = Math.trunc((480 - 0x9a) / 2);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArtImage art={art} sheet="menu" src={rect(...panel)} x={X} y={Y} />
      {choices.map((c, i) => (
        <div
          key={i}
          onMouseEnter={() => {
            if (i === sel) return;
            audio.play(SFX.menuHover);
            setSel(i);
          }}
          onClick={() => onPick(i)}
          data-testid={`engage-${i}`}
          style={{
            position: 'absolute',
            left: X + c.x,
            top: Y + c.y,
            width: c.hover[2] - c.hover[0],
            height: c.hover[3] - c.hover[1],
            cursor: 'pointer',
          }}
        >
          {sel === i && (
            <ArtImage art={art} sheet="menu" src={rect(...c.hover)} />
          )}
        </div>
      ))}
    </div>
  );
}

/** What this remake is and who to contact. */
function Disclaimer({ onClose }: { onClose: () => void }) {
  const p = { margin: '0 0 9px' };
  return (
    <div
      onClick={onClose}
      data-testid="disclaimer-modal"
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
          width: 420,
          padding: '16px 20px',
          background: '#4a3624',
          border: '2px solid #c8a050',
          boxShadow: '0 6px 24px #000',
          fontFamily: FONT,
          fontSize: 13,
          lineHeight: 1.35,
          color: '#f4e8d0',
        }}
      >
        <div style={{ fontSize: 18, color: '#f0d890', marginBottom: 10 }}>
          About this remake
        </div>
        <p style={p}>
          This is a non-commercial, fan-made remake of the 1997 game{' '}
          <i>Vlad Tepes Dracula</i>, also released as{' '}
          <i>Dracula: Reign of Terror</i>, by ComputerHouse GBG AB, made to run
          in a web browser. It is not affiliated with or endorsed by the
          original developers, publishers or rights holders.
        </p>
        <p style={p}>
          I do not own the game. All original artwork, sounds, music, names and
          other content remain the property of their respective owners. The game
          is no longer sold or supported and is treated as abandonware; it is
          shared here only to keep it playable and for preservation.
        </p>
        <p style={p}>
          If you run into problems, or if you hold rights to this game and have
          a legal concern, please contact me at{' '}
          <a href="mailto:steven@snoei.dev" style={{ color: '#f0d890' }}>
            steven@snoei.dev
          </a>{' '}
          and it will be dealt with promptly, including taking it down if
          requested.
        </p>
        <div style={{ textAlign: 'right' }}>
          <span
            onClick={onClose}
            data-testid="disclaimer-close"
            style={{ cursor: 'pointer', color: '#f0d890', fontSize: 15 }}
          >
            Close
          </span>
        </div>
      </div>
    </div>
  );
}
