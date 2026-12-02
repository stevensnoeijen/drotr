import { Container, Texture } from 'pixi.js';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { SceneManager } from '~/engine/ui/scene-manager';
import { fakeCanvas2d } from '~/test/fake-canvas-2d';

import type { GameState } from '../campaign/state';
import type { Art } from '../data/assets';
import { showGameMenu } from './game-menu-scene';

vi.mock('../audio/sounds', () => ({
  audio: { play: vi.fn() },
  SFX: { menuClick: 1 },
}));

const art = { texture: () => Texture.EMPTY } as unknown as Art;

describe('showGameMenu', () => {
  let restore = () => {};
  beforeAll(() => (restore = fakeCanvas2d()));
  afterAll(() => restore());

  const setup = () => {
    const scenes = new SceneManager(new Container(), {
      width: 640,
      height: 480,
    });
    const o = {
      art,
      game: { version: 1, week: 1, year: 1456 } as unknown as GameState,
      settings: () => [50, 50, 50, 97, 50, 50, 50],
      onSettings: vi.fn(),
      onLoad: vi.fn(),
      onMainMenu: vi.fn(),
      onClose: vi.fn(),
    };
    showGameMenu(scenes, o);
    return { scenes, o };
  };

  it('opens the panels and comes back to the list', () => {
    const { scenes } = setup();
    expect(scenes.current?.name).toBe('game-menu');
    scenes.current?.perform('item:Options');
    expect(scenes.current?.name).toBe('options');
    scenes.current?.perform('cancel');
    expect(scenes.current?.name).toBe('game-menu');
    scenes.current?.perform('item:Save game');
    expect(scenes.current?.name).toBe('save');
    scenes.current?.perform('cancel');
    scenes.current?.perform('item:Load game');
    expect(scenes.current?.name).toBe('load');
    scenes.destroy();
  });

  it('continues or leaves for the main menu', () => {
    const { scenes, o } = setup();
    scenes.current?.perform('item:Continue');
    expect(o.onClose).toHaveBeenCalled();
    scenes.current?.perform('item:Main menu');
    expect(o.onMainMenu).toHaveBeenCalled();
    scenes.destroy();
  });
});
