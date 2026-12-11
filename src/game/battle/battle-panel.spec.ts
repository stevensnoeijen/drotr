import { Container, Sprite, Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

import type { Rect } from '~/engine/assets/art-library';
import { FogGrid } from '~/engine/grid/fog';

import { SFX } from '../audio/sounds';
import { createBattlePanel, type BattlePanelOptions } from './battle-panel';
import type { Command } from './orders';

/** Textures named after the rectangle they cut, so tests can tell which image is shown. */
const textures = new Map<string, Texture>();
const texture = (sheet: string, r: Rect) => {
  const k = `${sheet}:${r.x},${r.y}`;
  let t = textures.get(k);
  if (!t) {
    t = new Texture({ source: Texture.WHITE.source });
    t.label = k;
    textures.set(k, t);
  }
  return t;
};

const make = (over: Partial<BattlePanelOptions> = {}) => {
  const calls = {
    command: vi.fn<(c: Command) => void>(),
    retreat: vi.fn(),
    minimap: vi.fn<(fx: number, fy: number) => void>(),
    play: vi.fn<(id: number) => void>(),
  };
  const panel = createBattlePanel({
    texture,
    minimapRect: { x: 0, y: 0x96a, w: 128, h: 128 },
    fog: new FogGrid(128, 2),
    canLeave: true,
    escHint: 'Esc: menu',
    onCommand: calls.command,
    onRetreat: calls.retreat,
    onMinimap: calls.minimap,
    play: calls.play,
    ...over,
  });
  const find = (label: string) =>
    panel.view.getChildByLabel(label, true) as Sprite;
  return { panel, calls, find };
};
const status = { player: 12, enemy: 9, selected: 0, mode: null };
const noMinimap = () => ({
  units: [],
  view: { x: 0, y: 0, width: 0.1, height: 0.1 },
});
const event = (x = 0, y = 0) =>
  ({ getLocalPosition: () => ({ x, y }) }) as never;

describe('battle panel', () => {
  it('gives every order, stance and the Council its button', () => {
    const { find } = make();
    for (const c of [
      'walk',
      'attack',
      'stop',
      'guard',
      'patrol',
      'flee',
      'leave',
      'manoeuvre',
      'coward',
      'normal',
      'berserk',
      'council',
    ]) {
      expect(find(`cmd-${c}`)).toBeInstanceOf(Sprite);
    }
    expect(find('cmd-walk').position).toMatchObject({ x: 0xf, y: 0xaa });
  });

  it('runs a command on a click, with the order click sound', () => {
    const { find, calls } = make();
    find('cmd-guard').emit('pointertap', event());
    expect(calls.command).toHaveBeenCalledWith('guard');
    expect(calls.play).toHaveBeenCalledWith(0x29);
    find('cmd-council').emit('pointertap', event());
    expect(calls.retreat).toHaveBeenCalled();
    expect(calls.play).toHaveBeenLastCalledWith(SFX.menuClick);
  });

  it('locks Flee, Leave and the Council where there is no retreat, and Manoeuvre always', () => {
    const { find, calls } = make({ canLeave: false });
    for (const c of ['flee', 'leave', 'council', 'manoeuvre']) {
      const b = find(`cmd-${c}`);
      expect(b.alpha).toBeLessThan(1);
      b.emit('pointertap', event());
    }
    expect(calls.command).not.toHaveBeenCalled();
    expect(calls.retreat).not.toHaveBeenCalled();
    expect(calls.play).not.toHaveBeenCalled();
    expect(find('cmd-walk').alpha).toBe(1);
  });

  it('shows the status, or the hovered button’s tip with its hotkey', () => {
    const { panel, find } = make();
    panel.update(status, noMinimap, 0);
    expect(panel.text()).toEqual(['Ours 12  Foes 9', 'Esc: menu']);
    find('cmd-berserk').emit('pointerover', event());
    panel.update({ ...status, selected: 3 }, noMinimap, 0);
    expect(panel.text()).toEqual([
      'Berserk: no surrender, no mercy - B',
      '3 selected',
    ]);
    find('cmd-berserk').emit('pointerout', event());
    panel.update(status, noMinimap, 0);
    expect(panel.text()[0]).toBe('Ours 12  Foes 9');
  });

  it('shows the hover image on hover, and keeps the active mode’s button lit', () => {
    const { panel, find } = make();
    const walk = find('cmd-walk');
    const normal = walk.texture;
    walk.emit('pointerover', event());
    const hover = walk.texture;
    expect(hover).not.toBe(normal);
    walk.emit('pointerout', event());
    expect(walk.texture).toBe(normal);
    panel.update({ ...status, mode: 'walk' }, noMinimap, 0);
    expect(walk.texture).toBe(hover);
    panel.update(status, noMinimap, 0);
    expect(walk.texture).toBe(normal);
    // A locked button never lights up.
    const m = find('cmd-manoeuvre');
    const before = m.texture;
    m.emit('pointerover', event());
    expect(m.texture).toBe(before);
  });

  it('centres the map where the minimap is clicked', () => {
    const { find, calls } = make();
    find('minimap').emit('pointertap', event(31, 93));
    expect(calls.minimap).toHaveBeenCalledWith(0.25, 0.75);
    find('minimap').emit('pointertap', event(-5, 500));
    expect(calls.minimap).toHaveBeenLastCalledWith(0, 1);
  });

  it('redraws the minimap a few times a second, not every frame', () => {
    const { panel } = make();
    const view = vi.fn(noMinimap);
    panel.update(status, view, 0.016);
    panel.update(status, view, 0.016);
    expect(view).toHaveBeenCalledTimes(1);
    panel.update(status, view, 0.2);
    expect(view).toHaveBeenCalledTimes(2);
  });

  it('leaves nothing behind when destroyed', () => {
    const { panel } = make();
    const parts: Container[] = [];
    const walk = (c: Container) => {
      parts.push(c);
      c.children.forEach(walk);
    };
    walk(panel.view);
    panel.destroy();
    expect(parts.every((c) => c.destroyed)).toBe(true);
  });
});
