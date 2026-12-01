import { useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import { DEFAULT_SETTINGS, saveSettings, SLIDERS } from '../ui/settings';

/** Options panel (FUN_0041e350): MENU.ART y 0x2e4..0x4c4, OK/Cancel/Default buttons from its FUN_0045db60 calls. */
export function Options({
  art,
  go,
  settings,
  onChange,
  onDone,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  settings: number[];
  onChange: (v: number[]) => void;
  onDone?: () => void;
}) {
  const [v, setV] = useState(settings);
  const close = () => (onDone ? onDone() : go('menu'));
  return (
    <>
      <ArtImage art={art} sheet="menu" src={rect(0, 0x2e4, 640, 0x4c4)} />
      {SLIDERS.map((name, i) => (
        <Slider
          key={name}
          art={art}
          label={name}
          x={0x19d}
          y={0x44 + i * 0x34}
          value={v[i]}
          onChange={(val) => {
            const n = [...v];
            n[i] = val;
            setV(n);
            onChange(n);
          }}
        />
      ))}
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0xa6}
        normal={rect(0x70, 0x38a, 0xd9, 0x3ba)}
        hover={rect(0x1fd, 0x1e0, 0x266, 0x210)}
        onClick={() => {
          saveSettings(v);
          close();
        }}
      />
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0xef}
        normal={rect(0x70, 0x3d3, 0xd9, 0x403)}
        hover={rect(0x1fd, 0x211, 0x266, 0x241)}
        onClick={() => {
          onChange(settings);
          close();
        }}
      />
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0x138}
        normal={rect(0x70, 0x41c, 0xd9, 0x44c)}
        hover={rect(0x1fd, 0x272, 0x266, 0x2a2)}
        onClick={() => {
          setV([...DEFAULT_SETTINGS]);
          onChange([...DEFAULT_SETTINGS]);
        }}
      />
    </>
  );
}

/**
 * The EXE's own slider (FUN_0045e300 setup, FUN_0045e3d0 input, FUN_0045e7b0 draw), one per row at (0x19d, 0x44 + 0x34*i):
 * value 0..0x61; the 29x12 knob (MENU.ART 0x1fd,0x242-0x21a,0x24e) is drawn at (x+0x21+value, y+0xc) and dragged;
 * arrow areas (x+10, y+0xd) and (x+0xa7, y+0xd), 17x10, step by 1 and show the pressed arrow (0x21b,0x242-0x22c,0x24c);
 * clicking the track left or right of the knob steps by 5.
 */
const MAX = 0x61;
const KNOB = rect(0x1fd, 0x242, 0x21a, 0x24e);
const PRESSED = rect(0x21b, 0x242, 0x22c, 0x24c);
function Slider({
  art,
  label,
  x,
  y,
  value,
  onChange,
}: {
  art: Art;
  label: string;
  x: number;
  y: number;
  value: number;
  onChange: (v: number) => void;
}) {
  const v = Math.max(0, Math.min(MAX, Math.round(value)));
  const set = (n: number) => onChange(Math.max(0, Math.min(MAX, n)));
  const [pressed, setPressed] = useState<'left' | 'right' | null>(null);
  const drag = useRef<{ start: number; from: number; scale: number } | null>(
    null
  );
  const area = (l: number, w: number) => ({
    position: 'absolute' as const,
    left: x + l,
    top: y + 0xd,
    width: w,
    height: 10,
  });
  return (
    <div
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={MAX}
      aria-valuenow={v}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') set(v - 1);
        else if (e.key === 'ArrowRight') set(v + 1);
      }}
    >
      {/* track: left of the knob -5, right of it +5 */}
      <div style={area(0x21, v)} onPointerDown={() => set(v - 5)} />
      <div
        style={area(0x3e + v, 0xae - 0x3e - v)}
        onPointerDown={() => set(v + 5)}
      />
      <div
        style={area(10, 17)}
        onPointerDown={() => {
          setPressed('left');
          set(v - 1);
        }}
        onPointerUp={() => setPressed(null)}
        onPointerLeave={() => setPressed(null)}
      />
      <div
        style={area(0xa7, 17)}
        onPointerDown={() => {
          setPressed('right');
          set(v + 1);
        }}
        onPointerUp={() => setPressed(null)}
        onPointerLeave={() => setPressed(null)}
      />
      {pressed && (
        <ArtImage
          art={art}
          sheet="menu"
          src={PRESSED}
          x={x + (pressed === 'left' ? 10 : 0xa7)}
          y={y + 0xd}
          style={{ pointerEvents: 'none' }}
        />
      )}
      <ArtImage
        art={art}
        sheet="menu"
        src={KNOB}
        x={x + 0x21 + v}
        y={y + 0xc}
        style={{ cursor: 'pointer', touchAction: 'none' }}
      />
      <div
        style={{
          position: 'absolute',
          left: x + 0x21 + v,
          top: y + 0xc,
          width: KNOB.w,
          height: KNOB.h,
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = {
            start: e.clientX,
            from: v,
            scale:
              (e.currentTarget as HTMLElement).getBoundingClientRect().width /
              KNOB.w,
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) set(d.from + Math.round((e.clientX - d.start) / d.scale));
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
      />
    </div>
  );
}
