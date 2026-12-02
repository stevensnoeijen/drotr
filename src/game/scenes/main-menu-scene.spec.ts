import { Texture } from 'pixi.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { fakeCanvas2d } from '~/test/fake-canvas-2d';

import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import {
  BAND_X,
  itemImage,
  mainMenuScene,
  menuBands,
  type MainMenuOptions,
} from './main-menu-scene';

vi.mock('../audio/sounds', () => ({
  audio: { play: vi.fn() },
  SFX: { menuHover: 1, menuBack: 2, menuClick: 3, newGame: 4, continueGame: 5 },
}));

/** The menu items as gamedata.json has them. */
const MENU: GameData['menu'] = [
  { x: 128, y: 164, hover: [0, 480, 121, 518], disabled: [388, 480, 509, 518] },
  { x: 128, y: 201, hover: [0, 518, 121, 556], disabled: [388, 518, 509, 556] },
  { x: 128, y: 244, hover: [0, 556, 121, 594], disabled: [388, 556, 509, 594] },
  { x: 95, y: 289, hover: [0, 594, 185, 626], disabled: [388, 594, 573, 626] },
  { x: 128, y: 328, hover: [0, 626, 121, 664], disabled: [388, 626, 509, 664] },
  { x: 128, y: 367, hover: [0, 664, 121, 702], disabled: [388, 664, 509, 702] },
  { x: 128, y: 411, hover: [0, 702, 121, 740], disabled: [388, 702, 509, 740] },
];

describe('menuBands', () => {
  it('splits the space halfway between items, 6 px past the ends', () => {
    const b = menuBands(MENU);
    expect(b[0]).toEqual({ top: 158, bottom: (164 + 38 + 201) / 2 });
    expect(b[1].top).toBe(b[0].bottom);
    expect(b[6].bottom).toBe(411 + 38 + 6);
    // No gaps between neighbours.
    for (let i = 1; i < b.length; i++) expect(b[i].top).toBe(b[i - 1].bottom);
  });
});

describe('itemImage', () => {
  it('takes hover, pressed (+194 px) and disabled from their columns', () => {
    expect(itemImage(MENU[0], 'hover')).toEqual({
      x: 0,
      y: 480,
      w: 121,
      h: 38,
    });
    expect(itemImage(MENU[0], 'pressed')).toEqual({
      x: 194,
      y: 480,
      w: 121,
      h: 38,
    });
    expect(itemImage(MENU[0], 'disabled')).toEqual({
      x: 388,
      y: 480,
      w: 121,
      h: 38,
    });
  });
});

const art = { texture: () => Texture.EMPTY } as unknown as Art;
const menu = (o: Partial<MainMenuOptions> = {}) => {
  const opts: MainMenuOptions = {
    art,
    gd: { menu: MENU } as GameData,
    hasGame: false,
    canLoad: false,
    go: vi.fn(),
    onNew: vi.fn(),
    onContinue: vi.fn(),
    onExit: vi.fn(),
    ...o,
  };
  return { scene: mainMenuScene(opts), opts };
};

describe('mainMenuScene', () => {
  let restore = () => {};
  beforeAll(() => (restore = fakeCanvas2d()));
  afterAll(() => restore());

  it('starts a new game from Engage without a campaign', () => {
    const { scene, opts } = menu();
    scene.perform('item:0');
    expect(opts.onNew).toHaveBeenCalled();
    scene.destroy();
  });

  it('opens the Engage dialog with a campaign, and picks from it', () => {
    const { scene, opts } = menu({ hasGame: true, canLoad: true });
    scene.perform('item:0');
    expect(scene.regionOf('engage')).not.toBeNull();
    // The menu below does not react while the dialog is up.
    scene.perform('item:4');
    expect(opts.go).not.toHaveBeenCalled();
    scene.perform('engage:0');
    expect(opts.onContinue).toHaveBeenCalled();
    expect(scene.regionOf('engage')).toBeNull();
    scene.destroy();
  });

  it('ignores Load and Save when there is nothing to load or save', () => {
    const { scene, opts } = menu();
    scene.perform('item:1');
    scene.perform('item:2');
    expect(opts.go).not.toHaveBeenCalled();
    scene.perform('item:4');
    expect(opts.go).toHaveBeenCalledWith('options');
    scene.destroy();
  });

  it('goes to the other screens and exits', () => {
    const { scene, opts } = menu({ hasGame: true, canLoad: true });
    for (const i of [1, 2, 3, 5]) scene.perform(`item:${i}`);
    expect(vi.mocked(opts.go).mock.calls.map((c) => c[0])).toEqual([
      'load',
      'save',
      'intro',
      'credits',
    ]);
    scene.perform('item:6');
    expect(opts.onExit).toHaveBeenCalled();
    scene.destroy();
  });

  it('names its parts, the menu bands at the band column', () => {
    const { scene } = menu();
    expect(scene.regionOf('menu-0')).toMatchObject({ x: BAND_X, y: 158 });
    expect(scene.regionOf('disclaimer-modal')).toBeNull();
    scene.destroy();
  });
});
