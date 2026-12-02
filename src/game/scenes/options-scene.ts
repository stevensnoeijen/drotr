import { rect } from '~/engine/assets/art-library';
import { Scene } from '~/engine/ui/scene';
import { Slider, type SliderLayout } from '~/engine/ui/slider';

import type { Art, ArtName } from '../data/assets';
import { DEFAULT_SETTINGS, saveSettings, SLIDERS } from '../ui/settings';
import { CANCEL, image, menuButton, OK } from './kit';

/**
 * The EXE's own slider (FUN_0045e300 setup, FUN_0045e3d0 input, FUN_0045e7b0
 * draw), relative to its row origin: value 0..0x61; the 29x12 knob is drawn
 * at (0x21 + value, 0xc) and dragged; the arrow areas (10, 0xd) and
 * (0xa7, 0xd), 17x10, step by 1 and show the pressed arrow; clicking the
 * track left or right of the knob steps by 5.
 */
export const OPTIONS_SLIDER: SliderLayout = {
  max: 0x61,
  knob: { x: 0x21, y: 0xc, w: 29, h: 12 },
  track: { x: 0x21, end: 0xae, y: 0xd, h: 10 },
  left: { x: 10, y: 0xd, w: 17, h: 10 },
  right: { x: 0xa7, y: 0xd, w: 17, h: 10 },
  arrowStep: 1,
  pageStep: 5,
};
const KNOB = rect(0x1fd, 0x242, 0x21a, 0x24e);
const PRESSED = rect(0x21b, 0x242, 0x22c, 0x24c);

/** Where row `i`'s slider sits. */
export const sliderOrigin = (i: number) => ({ x: 0x19d, y: 0x44 + i * 0x34 });

export interface OptionsOptions {
  art: Art;
  settings: number[];
  /** Every change, for live preview (volumes, brightness). */
  onChange: (v: number[]) => void;
  /** Leaves the panel. */
  onClose: () => void;
}

/** Options panel (FUN_0041e350): MENU.ART y 0x2e4..0x4c4, OK/Cancel/Default buttons from its FUN_0045db60 calls. */
export function optionsScene(o: OptionsOptions): Scene {
  const scene = new Scene('options');
  const v = scene.view;
  v.addChild(image(o.art, rect(0, 0x2e4, 640, 0x4c4)));
  let values = [...o.settings];
  let focus: Slider<ArtName> | null = null;
  const sliders = SLIDERS.map((name, i) => {
    const s: Slider<ArtName> = new Slider<ArtName>({
      art: o.art,
      sheet: 'menu',
      layout: OPTIONS_SLIDER,
      ...sliderOrigin(i),
      value: values[i],
      knob: KNOB,
      pressed: PRESSED,
      onChange: (val) => {
        values = values.map((x, j) => (j === i ? val : x));
        o.onChange(values);
      },
      onFocus: () => (focus = s),
    });
    s.label = name;
    v.addChild(s);
    return s;
  });
  scene.onKey((e) => !!focus && focus.handleKey(e.key));

  const ok = () => {
    saveSettings(values);
    o.onClose();
  };
  const cancel = () => {
    o.onChange(o.settings);
    o.onClose();
  };
  const defaults = () => {
    values = [...DEFAULT_SETTINGS];
    sliders.forEach((s, i) => (s.value = values[i]));
    o.onChange([...DEFAULT_SETTINGS]);
  };
  v.addChild(
    menuButton(o.art, { x: 0x70, y: 0xa6, ...OK, onClick: ok }),
    menuButton(o.art, { x: 0x70, y: 0xef, ...CANCEL, onClick: cancel }),
    menuButton(o.art, {
      x: 0x70,
      y: 0x138,
      normal: rect(0x70, 0x41c, 0xd9, 0x44c),
      hover: rect(0x1fd, 0x272, 0x266, 0x2a2),
      onClick: defaults,
    })
  );
  scene.action('ok', ok);
  scene.action('cancel', cancel);
  scene.action('default', defaults);
  scene.region('ok', () => ({ x: 0x70, y: 0xa6, w: 0x69, h: 0x30 }));
  scene.region('cancel', () => ({ x: 0x70, y: 0xef, w: 0x69, h: 0x30 }));
  scene.region('default', () => ({ x: 0x70, y: 0x138, w: 0x69, h: 0x30 }));
  return scene;
}
