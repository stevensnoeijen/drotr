import { useRef, useState } from 'react';
import type { Screen } from './screen';
import { rect } from '~/engine/assets/art-library';
import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { menuLayout } from '../data/menu-layout';
import { ArtImage } from '../ui/art-image';
import { ArtButton } from '../ui/art-button';
import { ArtLabel } from '../ui/art-label';
import { audio, SFX } from '../audio/sounds';
import { usePanelKeys } from './use-panel-keys';
import {
  defaultSettings,
  saveSettings,
  SLIDERS,
  type Settings,
} from '../ui/settings';

/**
 * Options panel (FUN_0041e350): its MENU.ART panel and OK/Cancel/Default buttons from `menu-layout.json`.
 * The Autosave and Enhanced graphics switches are the remake's own, under the buttons.
 */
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
  const ok = () => {
    saveSettings(v);
    close();
  };
  const cancel = () => {
    onChange(initial);
    close();
  };
  // The buttons' keys: Enter, Esc and D (FUN_0041e350).
  usePanelKeys({ ok, cancel, defaults: () => change(defaultSettings()) });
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
      <ArtLabel x={AUTOSAVE.x - 9} y={AUTOSAVE.y + 8} align="right">
        Autosave
      </ArtLabel>
      <Switch
        art={art}
        label="Autosave"
        x={AUTOSAVE.x}
        y={AUTOSAVE.y}
        on={v.autosave}
        onChange={(autosave) => change({ ...v, autosave })}
      />
      {/* two lines: one would reach past the panel's frame */}
      <ArtLabel x={ENHANCED.x - 9} y={ENHANCED.y} align="right">
        Enhanced
      </ArtLabel>
      <ArtLabel x={ENHANCED.x - 9} y={ENHANCED.y + 17} align="right">
        graphics
      </ArtLabel>
      <Badge x={ENHANCED.x - 96} y={ENHANCED.y + 20}>
        Beta
      </Badge>
      <Switch
        art={art}
        label="Enhanced graphics"
        x={ENHANCED.x}
        y={ENHANCED.y}
        on={v.enhancedGraphics}
        onChange={(enhancedGraphics) => change({ ...v, enhancedGraphics })}
      />
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0xa6}
        {...button(layout.ok)}
        onClick={ok}
      />
      <ArtButton
        art={art}
        sheet="menu"
        x={0x70}
        y={0xef}
        {...button(layout.cancel)}
        onClick={cancel}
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
        onPointerCancel={() => {
          drag.current = null;
        }}
      />
    </div>
  );
}

/**
 * The remake's two switches, between the Default button and the panel's inner
 * frame, their labels under the buttons' column.
 */
const AUTOSAVE = { x: 0xa0, y: 367 };
const ENHANCED = { x: 0xa0, y: AUTOSAVE.y + 41 };

/** A small framed tag, in the labels' gold, its right edge at `x`. */
function Badge({ x, y, children }: { x: number; y: number; children: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        right: 640 - x,
        top: y,
        width: 40,
        height: 15,
        border: '1px solid #a9782d',
        borderRadius: 3,
        background: 'rgba(58, 36, 17, 0.6)',
      }}
    >
      <ArtLabel x={5} y={2} size={11}>
        {children}
      </ArtLabel>
    </div>
  );
}

/**
 * The pieces of the first slider's frame in the panel art, as [left, right) columns from the slider's x, that make
 * up an on/off switch: the frame's left edge, the groove's two ends without the arrows, the frame's right edge.
 * Each is drawn `at` its column in the switch.
 */
const SWITCH_PIECES = (
  [
    [0, 8],
    [28, 34],
    [34, 62],
    [132, 159],
    [159, 164],
    [184, 195],
  ] as const
).map(([from, to], i, all) => ({
  from,
  to,
  at: all.slice(0, i).reduce((w, [l, r]) => w + r - l, 0),
}));
const SWITCH = {
  w: SWITCH_PIECES.reduce((w, p) => w + p.to - p.from, 0),
  h: 36,
  /** Where the knob sits for off, and where the groove ends (the knob's right edge for on). */
  knobOff: 13,
  grooveEnd: 69,
};

/**
 * An on/off switch drawn from the slider art: a short piece of the slider's frame with the knob at the left end of
 * its groove for off (dulled) and at the right end for on, as the slider shows 0 and its maximum. Click, Space or
 * Enter toggles.
 */
function Switch({
  art,
  label,
  x,
  y,
  on,
  onChange,
}: {
  art: Art;
  label: string;
  x: number;
  y: number;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const layout = menuLayout().options;
  // The first slider's frame, in the sheet.
  const fx = layout.panel[0] + 0x19d;
  const fy = layout.panel[1] + 0x44;
  const knob = rect(...layout.knob);
  const toggle = () => {
    audio.play(SFX.menuClick);
    onChange(!on);
  };
  return (
    <div
      role="switch"
      aria-label={label}
      aria-checked={on}
      tabIndex={0}
      onClick={toggle}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          // Enter here flips the switch, not the panel's OK.
          e.stopPropagation();
          toggle();
        }
      }}
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: SWITCH.w,
        height: SWITCH.h,
        cursor: 'pointer',
      }}
    >
      {SWITCH_PIECES.map((p) => (
        <ArtImage
          key={p.from}
          art={art}
          sheet="menu"
          src={rect(fx + p.from, fy, fx + p.to, fy + SWITCH.h)}
          x={p.at}
        />
      ))}
      <ArtImage
        art={art}
        sheet="menu"
        src={knob}
        x={on ? SWITCH.grooveEnd - knob.w : SWITCH.knobOff}
        y={0xc}
        // Off, the knob is dulled as well as moved, so the state reads at a glance.
        style={on ? undefined : { filter: 'brightness(0.6) saturate(0.5)' }}
      />
    </div>
  );
}
