import { testScenariosEnabled } from '../scenarios/enabled';
import { useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { hasAnySave } from '../campaign/save';
import { ArtImage } from '../ui/art-image';
import { audio, SFX } from '../audio/sounds';
import { FONT } from '../ui/text';
import { LanguagePicker } from '../ui/language-picker';

/** Main menu (FUN_00420230 case 0): MENU.ART background, per-item hover image at the positions from 0x46fef0/0x46ff10. */
export function MainMenu({
  art,
  gd,
  go,
  hasGame,
  onNew,
  onContinue,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  hasGame: boolean;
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
  const enabled = (i: number) => (i === 1 ? canLoad : i === 2 ? hasGame : true);
  return (
    <>
      <ArtImage art={art} sheet="menu" src={rect(0, 0, 640, 480)} />
      {gd.menu.map((m, i) => {
        // FUN_0041e610 picks the item by horizontal band (no dead gaps between items); the image rects only say what to draw.
        const top =
          i === 0
            ? m.y - 6
            : (gd.menu[i - 1].y +
                gd.menu[i - 1].hover[3] -
                gd.menu[i - 1].hover[1] +
                m.y) /
              2;
        const next = gd.menu[i + 1];
        const bottom = next
          ? (m.y + m.hover[3] - m.hover[1] + next.y) / 2
          : m.y + m.hover[3] - m.hover[1] + 6;
        const [l, t, r, bt] = m.hover;
        const [dl, dt, dr, db] = m.disabled;
        // hover = first column (0x46fd30), pressed = second column +194 (0x46fe10, drawn on click), disabled = third (0x46fda0)
        const src = !enabled(i)
          ? rect(dl, dt, dr, db)
          : pressed === i
            ? rect(l + 194, t, r + 194, bt)
            : rect(l, t, r, bt);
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
                left: 90,
                top,
                width: 200,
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

/** Continue / New game / Cancel dialog (FUN_00420230): background 0x46fe80 centred at ((640-225)/2, (480-154)/2), hover strips 0x46fe90 at the offsets in 0x46ff30 / 0x46ff40. */
const STRIP_Y = [18, 61, 99];
function EngageDialog({
  art,
  onPick,
}: {
  art: Art;
  onPick: (choice: number) => void;
}) {
  const [hover, setHover] = useState(-1);
  const X = Math.trunc((640 - 0xe1) / 2),
    Y = Math.trunc((480 - 0x9a) / 2);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <ArtImage
        art={art}
        sheet="menu"
        src={rect(0, 1744, 225, 1903)}
        x={X}
        y={Y}
      />
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(-1)}
          onClick={() => onPick(i)}
          data-testid={`engage-${i}`}
          style={{
            position: 'absolute',
            left: X + 42,
            top: Y + STRIP_Y[i],
            width: 142,
            height: 36,
            cursor: 'pointer',
          }}
        >
          {hover === i && (
            <ArtImage
              art={art}
              sheet="menu"
              src={rect(226, 1744 + i * 37, 368, 1780 + i * 37)}
            />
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
