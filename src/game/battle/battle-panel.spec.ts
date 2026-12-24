import { Container, Sprite, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Rect } from '~/engine/assets/art-library';
import { FogGrid } from '~/engine/grid/fog';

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
    minimap: vi.fn<(fx: number, fy: number) => void>(),
    minimapOrder: vi.fn<(fx: number, fy: number) => void>(),
    minimapTap: vi.fn<(fx: number, fy: number) => void>(),
    minimapDrag: vi.fn<(fx: number, fy: number) => void>(),
    play: vi.fn<(id: number) => void>(),
    formation: vi.fn<() => void>(),
  };
  const panel = createBattlePanel({
    texture,
    minimapRect: { x: 0, y: 0x96a, w: 128, h: 128 },
    fog: new FogGrid(128, 2),
    canLeave: true,
    onCommand: calls.command,
    onFormation: calls.formation,
    onMinimap: calls.minimap,
    onMinimapOrder: calls.minimapOrder,
    onMinimapTap: calls.minimapTap,
    onMinimapDrag: calls.minimapDrag,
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
const event = (x = 0, y = 0, button = 0) =>
  ({ button, getLocalPosition: () => ({ x, y }) }) as never;

describe('battle panel', () => {
  it('gives every order and stance its button, and has no Council button in a battle', () => {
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
    ]) {
      expect(find(`cmd-${c}`)).toBeInstanceOf(Sprite);
    }
    expect(find('cmd-council')).toBeNull();
    expect(find('cmd-walk').position).toMatchObject({ x: 0xf, y: 0xaa });
  });

  it('shows the Council button only in a visit, going back with the order click sound', () => {
    const onCouncil = vi.fn();
    const { panel, find, calls } = make({ onCouncil });
    const b = find('cmd-council');
    expect(b).toBeInstanceOf(Sprite);
    expect(b.position).toMatchObject({ x: 0x27, y: 0x136 });
    expect(b.texture.label).toBe('battle:358,3680');
    b.emit('pointerover', event());
    expect(b.texture.label).toBe('battle:358,3714');
    panel.update(status, noMinimap, 0);
    expect(panel.text()[0]).toBe('Council');
    b.emit('pointertap', event());
    expect(onCouncil).toHaveBeenCalledOnce();
    expect(calls.play).toHaveBeenCalledWith(0x29);
    expect(calls.command).not.toHaveBeenCalled();
  });

  it('runs a command on a click, with the order click sound', () => {
    const { find, calls } = make();
    find('cmd-guard').emit('pointertap', event());
    expect(calls.command).toHaveBeenCalledWith('guard');
    expect(calls.play).toHaveBeenCalledWith(0x29);
  });

  it('locks Leave where there is no retreat', () => {
    const { find, calls } = make({ canLeave: false });
    for (const c of ['leave']) {
      const b = find(`cmd-${c}`);
      expect(b.alpha).toBeLessThan(1);
      b.emit('pointertap', event());
    }
    expect(calls.command).not.toHaveBeenCalled();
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

  it('writes the status on the first and second line of the box at the bottom, like the EXE’s help', () => {
    const { find } = make();
    expect(find('status-0').position).toMatchObject({ x: 0x14, y: 0x1b0 });
    expect(find('status-1').position).toMatchObject({ x: 0x14, y: 0x1bf });
  });

  describe('the status box', () => {
    const box = (panel: { view: Container }) =>
      panel.view.getChildByLabel('help-box', true)!;

    it('is the box (15, 430)-(145, 465) of the original, over the two status lines', () => {
      const { panel } = make();
      expect(box(panel).hitArea).toMatchObject({
        x: 15,
        y: 430,
        width: 130,
        height: 35,
      });
    });

    it('opens the help on a left click, not on another button', () => {
      const onHelp = vi.fn();
      const { panel } = make({ onHelp });
      panel.update(status, noMinimap, 0);
      box(panel).emit('pointertap', event(0, 0, 2));
      expect(onHelp).not.toHaveBeenCalled();
      box(panel).emit('pointertap', event());
      expect(onHelp).toHaveBeenCalledTimes(1);
    });

    it('does not open the help while the Patrol click mode is set (FUN_0044ba30 tests mode 4)', () => {
      const onHelp = vi.fn();
      const { panel } = make({ onHelp });
      panel.update({ ...status, mode: 'patrol' }, noMinimap, 0);
      box(panel).emit('pointertap', event());
      expect(onHelp).not.toHaveBeenCalled();
      panel.update({ ...status, mode: 'walk' }, noMinimap, 0);
      box(panel).emit('pointertap', event());
      expect(onHelp).toHaveBeenCalledTimes(1);
    });

    it('says what it does while the mouse is over it (FUN_00450110)', () => {
      const { panel } = make();
      box(panel).emit('pointerover', event());
      panel.update({ ...status, selected: 3 }, noMinimap, 0);
      expect(panel.text()).toEqual([
        'Shows quickhelp.',
        'Click here for helpscreen.',
      ]);
      box(panel).emit('pointerout', event());
      panel.update(status, noMinimap, 0);
      expect(panel.text()).toEqual(['Ours 12  Foes 9', 'Esc: menu']);
    });
  });

  it('shows the health of the wall, tower or gate under the mouse, under a button’s tip', () => {
    const { panel, find } = make();
    const over = (part: 'wall' | 'tower' | 'gate', percent: number) =>
      panel.update(
        { ...status, selected: 2, structure: { part, percent } },
        noMinimap,
        0
      );
    over('wall', 78);
    expect(panel.text()).toEqual(['Wall 78%', '2 selected']);
    over('tower', 100);
    expect(panel.text()[0]).toBe('Tower 100%');
    over('gate', 0);
    expect(panel.text()[0]).toBe('Gate 0%');
    find('cmd-walk').emit('pointerover', event());
    over('gate', 0);
    expect(panel.text()[0]).toBe('Walk - W');
    find('cmd-walk').emit('pointerout', event());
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
    const m = make({ canLeave: false }).find('cmd-leave');
    const before = m.texture;
    m.emit('pointerover', event());
    expect(m.texture).toBe(before);
  });

  describe('control groups', () => {
    const groups = Array.from({ length: 10 }, (_, n) =>
      n === 2 ? { count: 9, active: true } : { count: 0, active: false }
    );
    const click = (shiftKey = false, ctrlKey = false) =>
      ({
        shiftKey,
        ctrlKey,
        getLocalPosition: () => ({ x: 0, y: 0 }),
      }) as never;

    it('draws ten slots in one row, 1 to 9 then 0, under the minimap', () => {
      const { find } = make();
      const at = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map(
        (n) => find(`group-${n}`).position
      );
      expect(at.map((p) => p.x)).toEqual(
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => 5 + i * 15)
      );
      expect(new Set(at.map((p) => p.y))).toEqual(new Set([146]));
      // The minimap ends at y 142, the first order buttons start at 170.
      expect(146 + 13).toBeLessThanOrEqual(170);
    });

    it('shows the slots only while a group holds troops', () => {
      const { panel, find } = make();
      const none = groups.map(() => ({ count: 0, active: false }));
      panel.update({ ...status, groups: none }, noMinimap, 0);
      expect(find('group-2').visible).toBe(false);
      expect(find('group-2').eventMode).toBe('none');
      panel.update({ ...status, groups }, noMinimap, 0);
      expect(find('group-2').visible).toBe(true);
      expect(find('group-3').visible).toBe(true);
      expect(find('group-3').eventMode).toBe('static');
      panel.update({ ...status, groups: none }, noMinimap, 0);
      expect(find('group-3').visible).toBe(false);
    });

    it('reads the group and its men in the hover tip, dimming empty slots', () => {
      const { panel, find } = make();
      panel.update({ ...status, groups }, noMinimap, 0);
      expect(find('group-2').alpha).toBe(1);
      expect(find('group-3').alpha).toBeLessThan(1);
      find('group-2').emit('pointerover', event());
      panel.update({ ...status, groups }, noMinimap, 0);
      expect(panel.text()[0]).toBe('Group 2: 9 men - 2');
      find('group-2').emit('pointerout', event());
      find('group-3').emit('pointerover', event());
      panel.update({ ...status, groups }, noMinimap, 0);
      expect(panel.text()[0]).toBe('Group 3: empty - 3');
    });

    it('selects, adds or saves on a click, and ignores a plain click on an empty slot', () => {
      const onGroup = vi.fn();
      const { panel, find } = make({ onGroup });
      panel.update({ ...status, groups }, noMinimap, 0);
      find('group-2').emit('pointertap', click());
      find('group-2').emit('pointertap', click(true));
      find('group-3').emit('pointertap', click());
      find('group-3').emit('pointertap', click(false, true));
      expect(onGroup.mock.calls).toEqual([
        [2, { shift: false, ctrl: false }],
        [2, { shift: true, ctrl: false }],
        [3, { shift: false, ctrl: true }],
      ]);
    });
  });

  it('shows the Formation walk switch where the EXE draws it: a red gem while on, grey while off', () => {
    const { panel, find } = make();
    const gem = find('formation-gem');
    expect(gem.position).toMatchObject({ x: 0x1b, y: 0x15e });
    expect(gem.texture.label).toBe('battle:193,4120');
    panel.update({ ...status, formation: true }, noMinimap, 0);
    expect(gem.texture.label).toBe('battle:175,4120');
    panel.update({ ...status, formation: false }, noMinimap, 0);
    expect(gem.texture.label).toBe('battle:193,4120');
  });

  it('flips formation walking on a left click on the gem or its label', () => {
    const { find, calls } = make();
    const sw = find('formation');
    expect(sw.hitArea).toMatchObject({
      x: 0x1b,
      y: 0x15e,
      width: 0x69,
      height: 0x12,
    });
    sw.emit('pointertap', event(0, 0, 2));
    expect(calls.formation).not.toHaveBeenCalled();
    sw.emit('pointertap', event());
    expect(calls.formation).toHaveBeenCalledTimes(1);
  });

  it('centres the map where the minimap is clicked', () => {
    const { find, calls } = make();
    find('minimap').emit('pointertap', event(31, 93));
    expect(calls.minimap).toHaveBeenCalledWith(0.25, 0.75);
    find('minimap').emit('pointertap', event(-5, 500));
    expect(calls.minimap).toHaveBeenLastCalledWith(0, 1);
  });

  it('sends an order, not the view, where the minimap is right-clicked', () => {
    const { find, calls } = make();
    find('minimap').emit('pointertap', event(31, 93, 2));
    expect(calls.minimapOrder).toHaveBeenCalledWith(0.25, 0.75);
    expect(calls.minimap).not.toHaveBeenCalled();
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

  describe('with a finger', () => {
    /** What is hit at a panel pixel, the topmost first, by the hit areas set for a finger. */
    const hit = (
      panel: ReturnType<typeof make>['panel'],
      x: number,
      y: number
    ) =>
      [...panel.view.children]
        .reverse()
        .filter((c) => c.eventMode === 'static' && c.hitArea)
        .filter((c) => c.hitArea!.contains(x - c.x, y - c.y))
        .map((c) => c.label);

    it('draws its text smooth at the resolution it is given, at the same size on screen', () => {
      const { panel, find } = make();
      const line = find('status-0');
      expect(line.scale.x).toBe(1);
      panel.setTextResolution(3);
      expect(line.scale.x).toBeCloseTo(1 / 3);
    });

    it('gives every button its whole cell, and the mouse its old areas back', () => {
      const { panel, find } = make();
      const before = find('formation').hitArea;
      expect(find('cmd-walk').hitArea).toBeFalsy();
      panel.setTouch(true);
      // Corners of the Attack button's cell, in the gaps around its 40x40 picture.
      for (const [x, y] of [
        [58, 168],
        [102, 168],
        [58, 212],
        [102, 212],
      ])
        expect(hit(panel, x, y)).toEqual(['cmd-attack']);
      expect(hit(panel, 57, 180)).toEqual(['cmd-walk']);
      expect(hit(panel, 103, 180)).toEqual(['cmd-stop']);
      panel.setTouch(false);
      expect(find('cmd-walk').hitArea).toBeNull();
      expect(find('formation').hitArea).toBe(before);
    });

    it.each([
      ['a battle', {}],
      ['a visit', { onCouncil: () => undefined }],
    ])(
      'never has two areas at one place, nor any over the minimap, in %s',
      (_, over) => {
        const { panel } = make(over);
        const groups = [{ count: 3, active: false }];
        panel.update({ ...status, groups }, noMinimap, 1);
        panel.setTouch(true);
        for (let y = 0.25; y < 480; y += 1)
          for (let x = 0.25; x < 160; x += 1) {
            const at = hit(panel, x, y);
            expect(at.length).toBeLessThan(2);
            if (y < 142) expect(at).toEqual([]);
          }
      }
    );

    it('shows four wide slots to a finger, from the minimap to the order buttons', () => {
      const { panel, find } = make();
      panel.update(status, noMinimap, 0);
      panel.setTouch(true);
      panel.update(status, noMinimap, 0);
      expect(hit(panel, 7, 143)).toEqual(['group-1']);
      expect(hit(panel, 152, 167)).toEqual(['group-4']);
      expect(hit(panel, 80, 168)).toEqual(['cmd-attack']);
      expect([1, 2, 3, 4].map((n) => find(`group-${n}`).position.x)).toEqual([
        6, 43, 80, 117,
      ]);
      for (const n of [5, 6, 7, 8, 9, 0]) {
        expect(find(`group-${n}`).visible).toBe(false);
        expect(find(`group-${n}`).eventMode).toBe('none');
      }
      // An empty slot is dimmed, not hidden.
      expect(find('group-2').visible).toBe(true);
      expect(find('group-2').alpha).toBeLessThan(1);
    });

    it('gives the mouse its row of ten back', () => {
      const { panel, find } = make();
      panel.setTouch(true);
      panel.setTouch(false);
      panel.update(
        { ...status, groups: [{ count: 3, active: false }] },
        noMinimap,
        0
      );
      expect(find('group-2').position.x).toBe(20);
      expect(find('group-0').visible).toBe(true);
    });

    /** A finger's event at a minimap pixel, on a canvas twice the panel's size. */
    const touch = (x: number, y: number, pointerId = 1) =>
      ({
        button: 0,
        pointerType: 'touch',
        pointerId,
        global: { x: x * 2, y: y * 2 },
        getLocalPosition: () => ({ x, y }),
      }) as never;

    it('hands over a tap on the minimap, though the finger shakes', () => {
      const { find, calls } = make();
      const m = find('minimap');
      m.emit('pointerdown', touch(31, 93));
      m.emit('globalpointermove', touch(34, 93));
      m.emit('pointertap', touch(31, 93));
      expect(calls.minimapTap.mock.calls).toEqual([[0.25, 0.75]]);
      expect(calls.minimapDrag).not.toHaveBeenCalled();
      expect(calls.minimap).not.toHaveBeenCalled();
    });

    it('drags the view over the minimap, also past its edge, with no tap at the end', () => {
      const { find, calls } = make();
      const m = find('minimap');
      m.emit('pointerdown', touch(31, 93));
      m.emit('globalpointermove', touch(62, 93));
      m.emit('globalpointermove', touch(62, 93, 2)); // another finger
      m.emit('globalpointermove', touch(200, 93));
      expect(calls.minimapDrag.mock.calls).toEqual([
        [0.5, 0.75],
        [1, 0.75],
      ]);
      m.emit('pointertap', touch(100, 93));
      m.emit('globalpointermove', touch(31, 93));
      expect(calls.minimapDrag).toHaveBeenCalledTimes(2);
      expect(calls.minimapTap).not.toHaveBeenCalled();
    });

    describe('held on a control', () => {
      beforeEach(() => void vi.useFakeTimers());
      afterEach(() => void vi.useRealTimers());

      it('shows a button’s help after 500 ms until the lift, and does not click it', () => {
        const { panel, find, calls } = make();
        const first = () => {
          panel.update(status, noMinimap, 0);
          return panel.text()[0];
        };
        const b = find('cmd-guard');
        const hold = (ms: number) => {
          b.emit('pointerover', touch(5, 5));
          b.emit('pointerdown', touch(5, 5));
          vi.advanceTimersByTime(ms);
        };
        const lift = () => {
          b.emit('pointerup', touch(5, 5));
          b.emit('pointertap', touch(5, 5));
        };
        hold(499);
        expect(first()).toBe('Ours 12  Foes 9');
        lift();
        expect(calls.command).toHaveBeenCalledTimes(1);
        hold(500);
        expect(first()).toBe('Guard - G');
        lift();
        expect(first()).toBe('Ours 12  Foes 9');
        expect(calls.command).toHaveBeenCalledTimes(1);
        // The next tap clicks again.
        hold(50);
        lift();
        expect(calls.command).toHaveBeenCalledTimes(2);
      });

      it('shows no help once the finger moved away', () => {
        const { panel, find } = make();
        const b = find('cmd-guard');
        b.emit('pointerdown', touch(5, 5));
        b.emit('globalpointermove', touch(11, 5)); // 12 canvas pixels
        vi.advanceTimersByTime(800);
        panel.update(status, noMinimap, 0);
        expect(panel.text()[0]).toBe('Ours 12  Foes 9');
      });

      it('shows the help of the status box the same way', () => {
        const onHelp = vi.fn();
        const { panel, find } = make({ onHelp });
        const c = find('help-box');
        c.emit('pointerdown', touch(5, 5));
        vi.advanceTimersByTime(500);
        panel.update(status, noMinimap, 0);
        expect(panel.text()[0]).toBe('Shows quickhelp.');
        c.emit('pointerup', touch(5, 5));
        c.emit('pointertap', touch(5, 5));
        panel.update(status, noMinimap, 0);
        expect(panel.text()[0]).toBe('Ours 12  Foes 9');
        expect(onHelp).not.toHaveBeenCalled();
      });

      describe('on a group slot', () => {
        const filled = [
          { count: 0, active: false },
          { count: 3, active: false },
        ];
        const press = (c: Sprite) => {
          c.emit('pointerdown', touch(5, 5));
          vi.advanceTimersByTime(500);
        };

        it('saves the selection on a long press and says so', () => {
          const onGroup = vi.fn();
          const { panel, find } = make({ onGroup });
          const now = { ...status, selected: 9, groups: filled };
          panel.setTouch(true);
          panel.update(now, noMinimap, 0);
          const c = find('group-2');
          press(c);
          c.emit('pointerup', touch(5, 5));
          c.emit('pointertap', touch(5, 5));
          expect(onGroup.mock.calls).toEqual([
            [2, { shift: false, ctrl: true }],
          ]);
          panel.update(now, noMinimap, 0.1);
          expect(panel.text()[0]).toBe('Group 2 saved: 9 men');
          panel.update(now, noMinimap, 2);
          expect(panel.text()[0]).toBe('Ours 12  Foes 9');
        });

        it('does nothing on a long press with nothing selected', () => {
          const onGroup = vi.fn();
          const { panel, find } = make({ onGroup });
          const now = { ...status, groups: filled };
          panel.setTouch(true);
          panel.update(now, noMinimap, 0);
          const c = find('group-1');
          press(c);
          c.emit('pointerup', touch(5, 5));
          c.emit('pointertap', touch(5, 5));
          panel.update(now, noMinimap, 0);
          expect(onGroup).not.toHaveBeenCalled();
          expect(panel.text()[0]).toBe('Ours 12  Foes 9');
        });

        it('selects a filled group on a tap and ignores an empty one', () => {
          const onGroup = vi.fn();
          const { panel, find } = make({ onGroup });
          panel.setTouch(true);
          panel.update({ ...status, groups: filled }, noMinimap, 0);
          for (const n of [1, 2]) {
            const c = find(`group-${n}`);
            c.emit('pointerdown', touch(5, 5));
            c.emit('pointerup', touch(5, 5));
            c.emit('pointertap', touch(5, 5));
          }
          expect(onGroup.mock.calls).toEqual([
            [1, { shift: false, ctrl: false }],
          ]);
        });
      });
    });

    it('does not drag the view with a mouse, nor before a finger goes down on the minimap', () => {
      const { find, calls } = make();
      const m = find('minimap');
      m.emit('pointerdown', event(31, 93));
      m.emit('globalpointermove', touch(62, 93));
      expect(calls.minimapDrag).not.toHaveBeenCalled();
    });
  });
});
