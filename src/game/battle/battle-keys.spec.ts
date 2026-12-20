import { describe, expect, it, vi } from 'vitest';

import { bindKeyChords } from '~/engine/input/key-chords';

import { battleKeyChords, type BattleKeyActions } from './battle-keys';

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
    'selectAll',
    'selectVisible',
    'assignGroup',
    'addGroupToSelection',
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

  it('selects all or all in view with CTRL and A or V, Shift or not', () => {
    const { target, actions } = setup();
    press(target, letter('a', { ctrlKey: true }));
    press(target, letter('a', { ctrlKey: true, shiftKey: true }));
    expect(actions.selectAll).toHaveBeenCalledTimes(2);
    expect(actions.selectVisible).not.toHaveBeenCalled();
    press(target, letter('v', { ctrlKey: true }));
    press(target, letter('v', { ctrlKey: true, shiftKey: true }));
    expect(actions.selectVisible).toHaveBeenCalledTimes(2);
  });

  it('assigns, adds and recalls control groups with the digits', () => {
    const { target, actions } = setup();
    press(target, { key: '4', code: 'Digit4', ctrlKey: true });
    press(target, { key: '$', code: 'Digit4', shiftKey: true });
    press(target, { key: '4', code: 'Digit4' });
    press(target, { key: '$', code: 'Digit4', ctrlKey: true, shiftKey: true });
    expect(actions.assignGroup.mock.calls).toEqual([[4], [4]]);
    expect(actions.addGroupToSelection.mock.calls).toEqual([[4]]);
    expect(actions.recallGroup).toHaveBeenCalledWith(4);
  });

  it('inverts in view with CTRL and Backspace, everywhere with Shift, once per press', () => {
    const { target, actions } = setup();
    press(target, { key: 'Backspace', ctrlKey: true });
    press(target, { key: 'Backspace', ctrlKey: true, repeat: true });
    press(target, { key: 'Backspace', ctrlKey: true, shiftKey: true });
    press(target, {
      key: 'Backspace',
      ctrlKey: true,
      shiftKey: true,
      repeat: true,
    });
    expect(actions.invertSelection.mock.calls).toEqual([[false], [true]]);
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
    expect(actions.invertSelection.mock.calls).toEqual([[false]]);
    expect(actions.selectSoldier.mock.calls).toEqual([[-1], [1]]);
    expect(actions.centreOnSoldier.mock.calls).toEqual([[-1], [1]]);
    expect(actions.toggleCentreView).toHaveBeenCalledTimes(1);
    expect(actions.toggleFormation).toHaveBeenCalledTimes(1);
    expect(actions.savePosition).toHaveBeenCalledWith(3);
    expect(actions.recallPosition).toHaveBeenCalledTimes(1);
  });
});
