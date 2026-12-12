import { useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { menuLayout } from '../data/menu-layout';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import {
  defaultSettings,
  saveSettings,
  SLIDERS,
  type Settings,
} from '../ui/settings';

/** Options panel (FUN_0041e350): its MENU.ART panel and OK/Cancel/Default buttons from `menu-layout.json`. */
export function Options({
  art,
  go,
  settings,
  onChange,
}: {
  art: Art;
  gd: GameData;
  go: (s: Screen) => void;
  settings: Settings;
  onChange: (v: Settings) => void;
}) {
  const [v, setV] = useState(settings);
  // The settings as the screen opened: they apply as they change, so Cancel puts these back.
  const [initial] = useState(settings);
  const close = () => go('menu');
  /** A change applies at once (the picture, the volumes); OK keeps it, Cancel undoes it. */
  const change = (n: Settings) => {
    setV(n);
    onChange(n);
  };
  const layout = menuLayout().options;
  const button = (b: typeof layout.ok) => ({
    normal: rect(...b.normal),
    hover: rect(...b.hover),
  });
  return (
    <>
      <ArtImage art={art} sheet="menu" src={rect(...layout.panel)} />
      {SLIDERS.map((name, i) => (
        <Slider
          key={name}
          art={art}
          label={name}
          x={0x19d}
          y={0x44 + i * 0x34}
          value={v.sliders[i]}
          onChange={(val) => {
            const sliders = [...v.sliders];
            sliders[i] = val;
            change({ ...v, sliders });
          }}
        />
      ))}
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0xa6}
        {...button(layout.ok)}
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
        {...button(layout.cancel)}
        onClick={() => {
          onChange(initial);
          close();
        }}
      />
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0x138}
        {...button(layout.defaults)}
        onClick={() => change(defaultSettings())}
      />
    </>
  );
}

/**
 * The EXE's own slider (FUN_0045e300 setup, FUN_0045e3d0 input, FUN_0045e7b0 draw), one per row at (0x19d, 0x44 + 0x34*i):
 * value 0..0x61; the knob (English MENU.ART 0x1fd,0x242-0x21a,0x24e) is drawn at (x+0x21+value, y+0xc) and dragged;
 * arrow areas (x+10, y+0xd) and (x+0xa7, y+0xd), 17x10, step by 1 and show the pressed arrow (English 0x21b,0x242-0x22c,0x24c);
 * clicking the track left or right of the knob steps by 5.
 */
const MAX = 0x61;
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
  const knob = rect(...menuLayout().options.knob);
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
          src={rect(...menuLayout().options.knobPressed)}
          x={x + (pressed === 'left' ? 10 : 0xa7)}
          y={y + 0xd}
          style={{ pointerEvents: 'none' }}
        />
      )}
      <ArtImage
        art={art}
        sheet="menu"
        src={knob}
        x={x + 0x21 + v}
        y={y + 0xc}
        style={{ cursor: 'pointer', touchAction: 'none' }}
      />
      <div
        style={{
          position: 'absolute',
          left: x + 0x21 + v,
          top: y + 0xc,
          width: knob.w,
          height: knob.h,
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = {
            start: e.clientX,
            from: v,
            scale:
              (e.currentTarget as HTMLElement).getBoundingClientRect().width /
              knob.w,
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
