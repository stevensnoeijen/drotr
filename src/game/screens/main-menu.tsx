import { testScenariosEnabled } from '../scenarios/enabled';
import { useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import { hasAnySave } from '../campaign/save';
import { ArtImage } from '../ui/art-image';
import { audio, SFX } from '../audio/sounds';
import { FONT } from '../ui/text';
import { LanguagePicker } from '../ui/language-picker';
import { menuLayout } from '../data/menu-layout';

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
  const [hover, setHover] = useState(-1);
  const [pressed, setPressed] = useState(-1);
  const [engage, setEngage] = useState(false);
  const [about, setAbout] = useState(false);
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
            {(hover === i || !enabled(i)) && (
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
                setHover(i);
                if (enabled(i)) audio.play(SFX.menuHover);
              }}
              onMouseLeave={() => {
                setHover(-1);
                setPressed(-1);
              }}
              onMouseDown={() => enabled(i) && setPressed(i)}
              onMouseUp={() => setPressed(-1)}
              onClick={() => {
                if (!enabled(i) || engage) return;
                audio.play(i === 6 ? SFX.menuBack : SFX.menuClick);
                actions[i]();
              }}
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
      {/* which build this is, for screenshots and bug reports; bottom right, under the disclaimer */}
      <div
        data-testid="build-info"
        style={{
          position: 'absolute',
          right: 640 - 617,
          top: 461,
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
      {about && <Disclaimer onClose={() => setAbout(false)} />}
      {engage && (
        <EngageDialog
          art={art}
          onPick={(c) => {
            setEngage(false);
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
  const [hover, setHover] = useState(-1);
  const { panel, choices } = menuLayout().engage;
  const X = Math.trunc((640 - (panel[2] - panel[0])) / 2),
    Y = Math.trunc((480 - 0x9a) / 2);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArtImage art={art} sheet="menu" src={rect(...panel)} x={X} y={Y} />
      {choices.map((c, i) => (
        <div
          key={i}
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(-1)}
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
          {hover === i && (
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
