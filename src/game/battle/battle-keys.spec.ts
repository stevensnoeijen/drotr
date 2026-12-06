import { describe, expect, it, vi } from 'vitest';

import { bindKeyChords } from '~/engine/input/key-chords';

import { battleKeyChords, type BattleKeyActions } from './battle-keys';
import { createSelectionControls } from './selection-controls';
import { testUnit } from '~/test/unit-fixtures';
import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';

const press = (target: EventTarget, init: KeyboardEventInit) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { cancelable: true, ...init })
  );
const letter = (l: string, init: KeyboardEventInit = {}) => ({
  key: l,
  code: `Key${l.toUpperCase()}`,
  ...init,
});

const fakeActions = () => {
  const names: (keyof BattleKeyActions)[] = [
    'selectKind',
    'assignGroup',
    'addToGroup',
    'recallGroup',
    'invertSelection',
    'selectSoldier',
    'centreOnSoldier',
    'savePosition',
    'recallPosition',
    'toggleCentreView',
    'toggleFormation',
  ];
  return Object.fromEntries(names.map((n) => [n, vi.fn()])) as {
    [K in keyof BattleKeyActions]: ReturnType<typeof vi.fn>;
  };
};

describe('battle key chords', () => {
  const setup = () => {
    const target = new EventTarget();
    const actions = fakeActions();
    bindKeyChords(
      battleKeyChords(actions as unknown as BattleKeyActions),
      () => true,
      target as unknown as Window
    );
    return { target, actions };
  };

  it('selects visible or all units of a kind with CTRL (+ SHIFT) and a letter', () => {
    const { target, actions } = setup();
    press(target, letter('s', { ctrlKey: true }));
    expect(actions.selectKind).toHaveBeenLastCalledWith(0, false);
    press(target, letter('k', { ctrlKey: true, shiftKey: true }));
    expect(actions.selectKind).toHaveBeenLastCalledWith(3, true);
    press(target, letter('n', { ctrlKey: true }));
    expect(actions.selectKind).toHaveBeenLastCalledWith(7, false);
    // The plain letters stay with the panel hotkeys.
    press(target, letter('s'));
    expect(actions.selectKind).toHaveBeenCalledTimes(3);
  });

  it('assigns, adds to and recalls control groups with the digits', () => {
    const { target, actions } = setup();
    press(target, { key: '4', code: 'Digit4', ctrlKey: true });
    press(target, { key: '$', code: 'Digit4', shiftKey: true });
    press(target, { key: '4', code: 'Digit4' });
    expect(actions.assignGroup).toHaveBeenCalledWith(4);
    expect(actions.addToGroup).toHaveBeenCalledWith(4);
    expect(actions.recallGroup).toHaveBeenCalledWith(4);
  });

  it('maps the soldier stepping, view and formation keys', () => {
    const { target, actions } = setup();
    press(target, { key: 'Backspace', ctrlKey: true });
    press(target, { key: 'ArrowLeft', ctrlKey: true });
    press(target, { key: 'ArrowRight', ctrlKey: true });
    press(target, { key: 'ArrowUp', ctrlKey: true });
    press(target, { key: 'ArrowDown', ctrlKey: true });
    press(target, { key: 'Tab' });
    press(target, { key: ' ', code: 'Space' });
    press(target, { key: 'F3', code: 'F3', ctrlKey: true });
    press(target, { key: 'F3', code: 'F3' });
    press(target, { key: 'F9', code: 'F9' });
    expect(actions.invertSelection).toHaveBeenCalledTimes(1);
    expect(actions.selectSoldier.mock.calls).toEqual([[-1], [1]]);
    expect(actions.centreOnSoldier.mock.calls).toEqual([[-1], [1]]);
    expect(actions.toggleCentreView).toHaveBeenCalledTimes(1);
    expect(actions.toggleFormation).toHaveBeenCalledTimes(1);
    expect(actions.savePosition).toHaveBeenCalledWith(3);
    expect(actions.recallPosition).toHaveBeenCalledTimes(1);
  });
});

describe('selection controls', () => {
  const px = (c: number) => c * CELL_PX + CELL_PX / 2;
  const setup = () => {
    const units: BattleEntity[] = [
      { ...testUnit(0, px(5), px(5)), kind: 0 },
      { ...testUnit(0, px(6), px(5)), kind: 0 },
      { ...testUnit(0, px(60), px(60)), kind: 0 },
    ];
    let corner = { x: 0, y: 0 };
    let centre = { x: 100, y: 100 };
    const centredOn: { x: number; y: number }[] = [];
    const controls = createSelectionControls({
      units: () => units,
      cameraCorner: () => corner,
      cameraCentre: () => centre,
      centreOn: (p) => {
        centredOn.push(p);
        centre = p;
      },
    });
    return {
      units,
      controls,
      centredOn,
      moveCamera: (p: { x: number; y: number }) => (corner = p),
    };
  };

  it('selects what is in view, then everything', () => {
    const { units, controls, moveCamera } = setup();
    controls.selectKind(0, false);
    expect(units.map((u) => !!u.selected)).toEqual([true, true, false]);
    moveCamera({ x: 55 * CELL_PX, y: 55 * CELL_PX });
    controls.selectKind(0, false);
    expect(units.map((u) => !!u.selected)).toEqual([false, false, true]);
    controls.selectKind(0, true);
    expect(units.every((u) => u.selected)).toBe(true);
  });

  it('recalls a control group and steps through the soldiers one at a time', () => {
    const { units, controls } = setup();
    units[0].selected = true;
    units[2].selected = true;
    controls.assignGroup(1);
    controls.invertSelection();
    expect(units.map((u) => !!u.selected)).toEqual([false, true, false]);
    controls.recallGroup(1);
    expect(units.map((u) => !!u.selected)).toEqual([true, false, true]);
    controls.selectSoldier(1);
    expect(units.map((u) => !!u.selected)).toEqual([true, false, false]);
    controls.selectSoldier(1);
    expect(units.map((u) => !!u.selected)).toEqual([false, true, false]);
  });

  it('centres on soldiers without selecting them, and on saved positions', () => {
    const { units, controls, centredOn } = setup();
    controls.centreOnSoldier(1);
    expect(centredOn.at(-1)).toEqual(units[0].position);
    expect(units.some((u) => u.selected)).toBe(false);
    controls.savePosition(2);
    controls.centreOnSoldier(1);
    controls.recallPosition(2);
    expect(centredOn.at(-1)).toEqual(units[0].position);
    controls.recallPosition(8);
    expect(centredOn).toHaveLength(3);
  });

  it('toggles formation walking and follows the selection while centre view is on', () => {
    const { units, controls, centredOn } = setup();
    expect(controls.formation()).toBe(true);
    controls.toggleFormation();
    expect(controls.formation()).toBe(false);
    units[1].selected = true;
    controls.follow();
    expect(centredOn).toHaveLength(0);
    controls.toggleCentreView();
    controls.follow();
    expect(centredOn).toEqual([units[1].position]);
    units[1].selected = false;
    controls.follow();
    expect(centredOn).toHaveLength(1);
  });
});
