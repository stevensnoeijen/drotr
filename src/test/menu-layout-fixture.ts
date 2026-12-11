import type { MenuLayout } from '../game/data/menu-layout';

/** The English edition's MENU.ART layout, as `npm run assets` extracts it, for tests of the menu screens. */
export const ENGLISH_MENU_LAYOUT: MenuLayout = {
  items: [
    {
      x: 128,
      y: 164,
      hover: [0, 480, 121, 518],
      pressed: [194, 480, 315, 518],
    },
    {
      x: 128,
      y: 201,
      hover: [0, 518, 121, 556],
      pressed: [194, 518, 315, 556],
      disabled: [388, 518, 509, 556],
    },
    {
      x: 128,
      y: 244,
      hover: [0, 556, 121, 594],
      pressed: [194, 556, 315, 594],
      disabled: [388, 556, 509, 594],
    },
    {
      x: 95,
      y: 289,
      hover: [0, 594, 185, 626],
      pressed: [194, 594, 379, 626],
    },
    {
      x: 128,
      y: 328,
      hover: [0, 626, 121, 664],
      pressed: [194, 626, 315, 664],
    },
    {
      x: 128,
      y: 367,
      hover: [0, 664, 121, 702],
      pressed: [194, 664, 315, 702],
    },
    {
      x: 128,
      y: 411,
      hover: [0, 702, 121, 740],
      pressed: [194, 702, 315, 740],
    },
  ],
  engage: {
    panel: [0, 1744, 225, 1903],
    choices: [
      {
        x: 42,
        y: 18,
        hover: [226, 1744, 368, 1780],
      },
      {
        x: 42,
        y: 61,
        hover: [226, 1781, 368, 1817],
      },
      {
        x: 42,
        y: 99,
        hover: [226, 1818, 368, 1854],
      },
    ],
  },
  cursor: [315, 480, 353, 518],
  options: {
    panel: [0, 740, 640, 1220],
    ok: {
      normal: [112, 906, 217, 954],
      hover: [509, 480, 614, 528],
    },
    cancel: {
      normal: [112, 979, 217, 1027],
      hover: [509, 529, 614, 577],
    },
    defaults: {
      normal: [112, 1052, 217, 1100],
      hover: [509, 626, 614, 674],
    },
    knob: [509, 578, 538, 590],
    knobPressed: [539, 578, 556, 588],
  },
  loadSave: {
    panel: [0, 1220, 640, 1700],
    ok: {
      normal: [112, 906, 217, 954],
      hover: [509, 480, 614, 528],
    },
    cancel: {
      normal: [112, 979, 217, 1027],
      hover: [509, 529, 614, 577],
    },
    saveTitle: [509, 675, 638, 741],
  },
};
