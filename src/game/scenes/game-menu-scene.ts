import { Rectangle, Text } from 'pixi.js';

import { Dialog } from '~/engine/ui/dialog';
import { Scene } from '~/engine/ui/scene';
import type { SceneManager } from '~/engine/ui/scene-manager';

import type { GameState } from '../campaign/state';
import type { Art } from '../data/assets';
import { FONT } from '../ui/fonts';
import { SCREEN } from './kit';
import { loadSaveScene } from './load-save-scene';
import { optionsScene } from './options-scene';

const ITEMS = [
  'Continue',
  'Options',
  'Save game',
  'Load game',
  'Main menu',
] as const;
export type GameMenuItem = (typeof ITEMS)[number];

/** Items' line height and the panel's vertical padding. */
const LINE = 30;
const PAD = 14;

/** The in-game menu's list: a framed panel over the dimmed screen; a click outside closes it. */
export function gameMenuScene(o: {
  onPick: (item: GameMenuItem) => void;
  onClose: () => void;
}): Scene {
  const scene = new Scene('game-menu');
  const d = new Dialog({
    stage: SCREEN,
    width: 220 + 4,
    contentHeight: ITEMS.length * LINE,
    padding: [PAD, 0],
    background: 0x4a3624,
    border: { width: 2, color: 0xc8a050 },
    shade: 0xaa / 255,
    shadow: true,
    onBackdrop: o.onClose,
  });
  ITEMS.forEach((label, i) => {
    const t = new Text({
      text: label,
      style: {
        fontFamily: FONT,
        fontSize: 18,
        fill: '#ffffff',
        dropShadow: {
          color: '#000000',
          alpha: 1,
          blur: 0,
          angle: Math.PI / 4,
          distance: Math.SQRT2,
        },
      },
    });
    t.anchor.set(0.5, 0.5);
    t.position.set(110, i * LINE + LINE / 2);
    t.eventMode = 'static';
    t.cursor = 'pointer';
    // The whole row answers, not just the letters.
    t.hitArea = new Rectangle(-110, -LINE / 2, 220, LINE);
    t.on('pointerover', () => (t.style.fill = '#f0d890'));
    t.on('pointerout', () => (t.style.fill = '#ffffff'));
    t.on('pointertap', () => o.onPick(label));
    d.content.addChild(t);
    scene.action(`item:${label}`, () => o.onPick(label));
  });
  const box = d.layout();
  ITEMS.forEach((label, i) =>
    scene.region(`game-menu-${label}`, () => ({
      x: box.x + 2,
      y: box.y + 2 + PAD + i * LINE,
      w: 220,
      h: LINE,
    }))
  );
  scene.view.addChild(d);
  return scene;
}

export interface GameMenuFlow {
  art: Art;
  game: GameState;
  /** The settings now (they change while the menu is open). */
  settings: () => number[];
  onSettings: (v: number[]) => void;
  onLoad: (s: GameState) => void;
  onMainMenu: () => void;
  onClose: () => void;
}

/**
 * The Esc menu in council and battle ("Back to the menu - ESC", help text
 * 0x46da44): continue, options, save, load or leave for the main menu
 * without losing the campaign (it is autosaved every week). Options, Save and
 * Load open their panels on the same stage and return to the list.
 */
export function showGameMenu(scenes: SceneManager, o: GameMenuFlow) {
  const list = () =>
    gameMenuScene({
      onClose: o.onClose,
      onPick: (item) => {
        if (item === 'Continue') o.onClose();
        else if (item === 'Main menu') o.onMainMenu();
        else if (item === 'Options') {
          scenes.show(
            optionsScene({
              art: o.art,
              settings: o.settings(),
              onChange: o.onSettings,
              onClose: back,
            }),
            { fade: false }
          );
        } else {
          scenes.show(
            loadSaveScene({
              art: o.art,
              mode: item === 'Save game' ? 'save' : 'load',
              game: o.game,
              onLoad: o.onLoad,
              onClose: back,
            }),
            { fade: false }
          );
        }
      },
    });
  const back = () => scenes.show(list(), { fade: false });
  scenes.show(list(), { fade: false });
}
