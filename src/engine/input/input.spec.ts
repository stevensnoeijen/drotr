import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { bindHotkeys } from './hotkeys';
import { bindKeyChords, chordOf, normaliseChord } from './key-chords';
import { bindPointerInput, type PointerInput } from './pointer-input';
import { entityAt, inBox, selectInBox, selectionBox } from './selection';

describe('selection', () => {
  it('spans a dragged box between its corners, whichever way it was dragged', () => {
    expect(selectionBox({ x: 50, y: 10 }, { x: 10, y: 40 }, true)).toEqual({
      x0: 10,
      y0: 10,
      x1: 50,
      y1: 40,
    });
  });

  it('turns a click into a small square around the pointer', () => {
    expect(selectionBox({ x: 0, y: 0 }, { x: 100, y: 100 }, false, 16)).toEqual(
      { x0: 84, y0: 84, x1: 116, y1: 116 }
    );
  });

  it('selects only what may be selected inside the box, and deselects the rest', () => {
    const units = [
      { position: { x: 5, y: 5 }, mine: true, selected: false },
      { position: { x: 5, y: 5 }, mine: false, selected: true },
      { position: { x: 500, y: 5 }, mine: true, selected: true },
      { mine: true, selected: true },
    ];
    const picked = selectInBox(
      units,
      { x0: 0, y0: 0, x1: 10, y1: 10 },
      (u) => u.mine
    );
    expect(picked).toEqual([units[0]]);
    expect(units.map((u) => u.selected)).toEqual([true, false, false, false]);
  });

  it('adds to or toggles the selection, only for what may be selected in the box', () => {
    const make = () => [
      { position: { x: 5, y: 5 }, mine: true, selected: false },
      { position: { x: 6, y: 5 }, mine: true, selected: true },
      { position: { x: 500, y: 5 }, mine: true, selected: true },
      { position: { x: 500, y: 6 }, mine: true, selected: false },
      { position: { x: 5, y: 5 }, mine: false, selected: true },
      { position: { x: 5, y: 5 }, mine: false, selected: false },
    ];
    const box = { x0: 0, y0: 0, x1: 10, y1: 10 };
    for (const [mode, selected] of [
      ['add', [true, true, true, false, true, false]],
      ['toggle', [true, false, true, false, true, false]],
    ] as const) {
      const units = make();
      const picked = selectInBox(units, box, (u) => u.mine, undefined, mode);
      expect(picked).toEqual([units[0], units[1]]);
      expect(units.map((u) => u.selected)).toEqual(selected);
    }
  });

  it('counts the box edges as inside', () => {
    expect(inBox({ x: 10, y: 0 }, { x0: 0, y0: 0, x1: 10, y1: 10 })).toBe(true);
  });

  it('finds the first matching entity under the pointer', () => {
    const units = [
      { position: { x: 0, y: 0 }, side: 0 },
      { position: { x: 10, y: 0 }, side: 1 },
      { position: { x: 5, y: 0 }, side: 1 },
    ];
    expect(entityAt(units, { x: 4, y: 0 }, 18, (u) => u.side === 1)).toBe(
      units[1]
    );
    expect(entityAt(units, { x: 100, y: 0 }, 18)).toBeUndefined();
  });

  it('picks by the point an entity is drawn at, when given one', () => {
    const units = [
      { position: { x: 0, y: 0 }, drawn: { x: 40, y: 0 }, selected: false },
    ];
    const drawn = (u: (typeof units)[number]) => u.drawn;
    expect(entityAt(units, { x: 4, y: 0 }, 18, undefined, drawn)).toBe(
      undefined
    );
    expect(entityAt(units, { x: 36, y: 0 }, 18, undefined, drawn)).toBe(
      units[0]
    );
    const box = { x0: 30, y0: -5, x1: 50, y1: 5 };
    expect(selectInBox(units, box, () => true)).toEqual([]);
    expect(selectInBox(units, box, () => true, drawn)).toEqual(units);
  });
});

const VIEW_LEFT = 160;
const press = (
  el: HTMLElement,
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {}
) =>
  el.dispatchEvent(
    new PointerEvent(type, {
      clientX: VIEW_LEFT + x,
      clientY: y,
      pointerType: 'mouse',
      ...init,
    })
  );

describe('bindPointerInput', () => {
  let el: HTMLElement;
  let input: PointerInput;
  let pinching: boolean;
  let clickUsed: boolean;
  let tapUsed: boolean;
  let longPressUsed: boolean;
  const calls = {
    box: vi.fn(),
    click: vi.fn(() => clickUsed),
    select: vi.fn(),
    order: vi.fn(),
    pan: vi.fn(),
    hover: vi.fn(),
    leave: vi.fn(),
    double: vi.fn(),
    tap: vi.fn(() => tapUsed),
    longPress: vi.fn(() => longPressUsed),
    longPressEnd: vi.fn(),
  };

  beforeEach(() => {
    el = document.createElement('div');
    pinching = false;
    clickUsed = false;
    tapUsed = false;
    longPressUsed = false;
    Object.values(calls).forEach((f) => f.mockClear());
    input = bindPointerInput({
      element: el,
      toView: (x, y) => ({ x: x - VIEW_LEFT, y }),
      inView: (p) => p.x >= 0,
      isPinching: () => pinching,
      onBox: calls.box,
      onClick: calls.click,
      onSelect: calls.select,
      onOrder: calls.order,
      onPan: calls.pan,
      onHover: calls.hover,
      onLeave: calls.leave,
      onDoubleClick: calls.double,
      onTap: calls.tap,
      onLongPress: calls.longPress,
      onLongPressEnd: calls.longPressEnd,
    });
  });
  afterEach(() => input.destroy());

  describe('with fingers', () => {
    const finger = (type: string, x: number, y = 10, pointerId = 1) =>
      press(el, type, x, y, { pointerType: 'touch', pointerId });
    const tap = (x: number, y = 10) => {
      finger('pointerdown', x, y);
      finger('pointerup', x, y);
    };

    it('takes a tap as an order when the game uses it, else selects', () => {
      tapUsed = true;
      tap(30);
      expect(calls.tap).toHaveBeenCalledWith({ x: 30, y: 10 });
      expect(calls.select).not.toHaveBeenCalled();
      tapUsed = false;
      tap(200);
      expect(calls.select).toHaveBeenCalledTimes(1);
      expect(calls.order).not.toHaveBeenCalled();
    });

    it('offers a tap to onClick first', () => {
      clickUsed = true;
      tap(30);
      expect(calls.tap).not.toHaveBeenCalled();
      expect(calls.select).not.toHaveBeenCalled();
    });

    it('never offers a mouse click as a tap', () => {
      press(el, 'pointerdown', 10, 10);
      press(el, 'pointerup', 10, 10);
      expect(calls.tap).not.toHaveBeenCalled();
      expect(calls.select).toHaveBeenCalledTimes(1);
    });

    it('is still a tap up to 10 px, and a box beyond', () => {
      finger('pointerdown', 10);
      finger('pointermove', 20);
      expect(calls.box).not.toHaveBeenCalled();
      finger('pointerup', 20);
      expect(calls.tap).toHaveBeenCalledTimes(1);
      finger('pointerdown', 10);
      finger('pointermove', 21, 40);
      expect(calls.box).toHaveBeenLastCalledWith({
        x: 10,
        y: 10,
        width: 11,
        height: 30,
      });
      finger('pointerup', 21, 40);
      expect(calls.tap).toHaveBeenCalledTimes(1);
      expect(calls.select).toHaveBeenLastCalledWith(
        { x: 10, y: 10 },
        { x: 21, y: 40 },
        true,
        { shift: false, ctrl: false }
      );
    });

    it('double-taps within 24 px, whatever the units selected by the first tap', () => {
      tap(10);
      tapUsed = true; // the first tap selected a unit
      tap(34);
      expect(calls.double).toHaveBeenCalledWith({ x: 34, y: 10 }, true);
      expect(calls.tap).toHaveBeenCalledTimes(1);
      calls.double.mockClear();
      tapUsed = false;
      tap(200);
      tap(225);
      expect(calls.double).not.toHaveBeenCalled();
    });

    it('does not double-tap after an order or a box', () => {
      tapUsed = true;
      tap(10);
      tap(10);
      expect(calls.tap).toHaveBeenCalledTimes(2);
      tapUsed = false;
      finger('pointerdown', 10);
      finger('pointermove', 50);
      finger('pointerup', 50);
      tap(10);
      expect(calls.double).not.toHaveBeenCalled();
    });

    it('drops the box when a second finger makes it a pinch, and what follows', () => {
      finger('pointerdown', 10);
      finger('pointermove', 50);
      pinching = true;
      finger('pointerdown', 90, 10, 2);
      expect(calls.box).toHaveBeenLastCalledWith(null);
      finger('pointerup', 90, 10, 2);
      pinching = false;
      finger('pointermove', 80);
      finger('pointerup', 80);
      expect(calls.select).not.toHaveBeenCalled();
      expect(calls.tap).not.toHaveBeenCalled();
      tap(10);
      expect(calls.double).not.toHaveBeenCalled();
    });

    it('ignores the moves and the release of another finger', () => {
      finger('pointerdown', 10);
      finger('pointermove', 60, 10, 2);
      finger('pointerup', 60, 10, 2);
      expect(calls.box).not.toHaveBeenCalled();
      expect(calls.select).not.toHaveBeenCalled();
      finger('pointerup', 10);
      expect(calls.select).toHaveBeenCalledTimes(1);
    });

    it('chooses nothing when the system takes the finger away', () => {
      finger('pointerdown', 10);
      finger('pointercancel', 10);
      expect(calls.tap).not.toHaveBeenCalled();
      expect(calls.select).not.toHaveBeenCalled();
      expect(input.dragging()).toBe(false);
    });

    describe('held for 500 ms', () => {
      beforeEach(() => {
        vi.useFakeTimers();
        longPressUsed = true;
      });
      afterEach(() => void vi.useRealTimers());

      it('is a long press until the lift, with no tap or box', () => {
        finger('pointerdown', 10);
        finger('pointermove', 15);
        vi.advanceTimersByTime(500);
        expect(calls.longPress).toHaveBeenCalledWith({ x: 10, y: 10 });
        expect(input.dragging()).toBe(false);
        finger('pointermove', 80);
        expect(calls.box).not.toHaveBeenCalledWith(expect.anything());
        expect(calls.longPressEnd).not.toHaveBeenCalled();
        finger('pointerup', 80);
        expect(calls.longPressEnd).toHaveBeenCalledOnce();
        expect(calls.click).not.toHaveBeenCalled();
        expect(calls.tap).not.toHaveBeenCalled();
        expect(calls.select).not.toHaveBeenCalled();
      });

      it('is still a tap when the game has no use for it', () => {
        longPressUsed = false;
        finger('pointerdown', 10);
        vi.advanceTimersByTime(800);
        finger('pointerup', 10);
        expect(calls.tap).toHaveBeenCalledOnce();
        expect(calls.longPressEnd).not.toHaveBeenCalled();
      });

      it('is a box once the finger moved over 10 px', () => {
        finger('pointerdown', 10);
        finger('pointermove', 21);
        vi.advanceTimersByTime(800);
        expect(calls.longPress).not.toHaveBeenCalled();
        finger('pointerup', 21);
        expect(calls.select).toHaveBeenCalledOnce();
      });

      it('ends when a second finger makes it a pinch, or it is cancelled', () => {
        finger('pointerdown', 10);
        vi.advanceTimersByTime(500);
        pinching = true;
        finger('pointerdown', 90, 10, 2);
        expect(calls.longPressEnd).toHaveBeenCalledTimes(1);
        finger('pointerup', 90, 10, 2);
        finger('pointerup', 10);
        pinching = false;
        finger('pointerdown', 10);
        vi.advanceTimersByTime(500);
        input.cancel();
        finger('pointerup', 10);
        expect(calls.longPressEnd).toHaveBeenCalledTimes(2);
        expect(calls.tap).not.toHaveBeenCalled();
      });

      it('is nothing special for the mouse', () => {
        press(el, 'pointerdown', 10, 10);
        vi.advanceTimersByTime(800);
        press(el, 'pointerup', 10, 10);
        expect(calls.longPress).not.toHaveBeenCalled();
        expect(calls.select).toHaveBeenCalledOnce();
      });
    });

    it('does not hover', () => {
      finger('pointerdown', 10);
      finger('pointermove', 50);
      expect(calls.hover).not.toHaveBeenCalled();
    });
  });

  it('forgets a press when cancelled, so letting go selects nothing', () => {
    press(el, 'pointerdown', 10, 10);
    press(el, 'pointermove', 60, 40);
    input.cancel();
    expect(input.dragging()).toBe(false);
    expect(calls.box).toHaveBeenLastCalledWith(null);
    press(el, 'pointerup', 60, 40);
    expect(calls.select).not.toHaveBeenCalled();
  });

  it('selects with a dragged box, showing the box while dragging', () => {
    press(el, 'pointerdown', 10, 10);
    expect(input.dragging()).toBe(true);
    press(el, 'pointermove', 60, 40);
    expect(calls.box).toHaveBeenLastCalledWith({
      x: 10,
      y: 10,
      width: 50,
      height: 30,
    });
    press(el, 'pointerup', 60, 40);
    expect(calls.box).toHaveBeenLastCalledWith(null);
    expect(calls.select).toHaveBeenCalledWith(
      { x: 10, y: 10 },
      { x: 60, y: 40 },
      true,
      { shift: false, ctrl: false }
    );
    expect(calls.click).not.toHaveBeenCalled();
    expect(input.dragging()).toBe(false);
  });

  it('treats a small wobble as a click, and keeps the selection when the click was used', () => {
    press(el, 'pointerdown', 10, 10);
    press(el, 'pointermove', 12, 11);
    press(el, 'pointerup', 12, 11);
    expect(calls.click).toHaveBeenCalledWith({ x: 12, y: 11 });
    expect(calls.select).toHaveBeenCalledWith(
      { x: 10, y: 10 },
      { x: 12, y: 11 },
      false,
      { shift: false, ctrl: false }
    );
    calls.select.mockClear();
    clickUsed = true;
    press(el, 'pointerdown', 10, 10);
    press(el, 'pointerup', 10, 10);
    expect(calls.select).not.toHaveBeenCalled();
  });

  it('reports a double-click once the second press is released', () => {
    press(el, 'pointerdown', 10, 10);
    press(el, 'pointerup', 10, 10);
    expect(calls.double).not.toHaveBeenCalled();
    press(el, 'pointerdown', 11, 10);
    press(el, 'pointerup', 11, 10);
    expect(calls.double).toHaveBeenCalledWith({ x: 11, y: 10 }, false);
    expect(calls.select).toHaveBeenCalledTimes(2);
    // A third press starts a new pair.
    press(el, 'pointerdown', 11, 10);
    press(el, 'pointerup', 11, 10);
    expect(calls.double).toHaveBeenCalledTimes(1);
  });

  it('does not count far apart presses as a double-click', () => {
    press(el, 'pointerdown', 10, 10);
    press(el, 'pointerup', 10, 10);
    press(el, 'pointerdown', 200, 10);
    press(el, 'pointerup', 200, 10);
    expect(calls.double).not.toHaveBeenCalled();
  });

  it('orders on a right click', () => {
    press(el, 'pointerdown', 30, 20, { button: 2 });
    expect(calls.order).toHaveBeenCalledWith(
      { x: 30, y: 20 },
      { queue: false }
    );
    expect(input.dragging()).toBe(false);
    press(el, 'pointerdown', 30, 20, { button: 2, shiftKey: true });
    expect(calls.order).toHaveBeenLastCalledWith(
      { x: 30, y: 20 },
      { queue: true }
    );
  });

  it('pans with the middle button, without selecting', () => {
    press(el, 'pointerdown', 10, 10, { button: 1 });
    press(el, 'pointermove', 50, 10, { movementX: 40, movementY: 0 });
    press(el, 'pointerup', 50, 10);
    expect(calls.pan).toHaveBeenCalledWith(40, 0);
    expect(calls.select).not.toHaveBeenCalled();
  });

  it('drags a box with Shift held instead of panning', () => {
    press(el, 'pointerdown', 10, 10, { shiftKey: true });
    press(el, 'pointermove', 50, 40, { shiftKey: true });
    press(el, 'pointerup', 50, 40, { shiftKey: true });
    expect(calls.pan).not.toHaveBeenCalled();
    expect(calls.box).toHaveBeenCalledWith(
      expect.objectContaining({ width: 40, height: 30 })
    );
    expect(calls.select).toHaveBeenCalledWith(
      { x: 10, y: 10 },
      { x: 50, y: 40 },
      true,
      { shift: true, ctrl: false }
    );
  });

  it('reads the modifiers at the release', () => {
    press(el, 'pointerdown', 10, 10, { shiftKey: true });
    press(el, 'pointerup', 10, 10, { ctrlKey: true });
    expect(calls.select).toHaveBeenCalledWith(
      { x: 10, y: 10 },
      { x: 10, y: 10 },
      false,
      { shift: false, ctrl: true }
    );
  });

  it('does not count presses with Shift or Ctrl as a double-click', () => {
    const click = (mods: PointerEventInit) => {
      press(el, 'pointerdown', 10, 10, mods);
      press(el, 'pointerup', 10, 10, mods);
    };
    for (const mods of [{ ctrlKey: true }, { shiftKey: true }]) {
      click(mods);
      click(mods);
      // Nor does a modified press pair with a plain one.
      click({});
      click(mods);
    }
    expect(calls.double).not.toHaveBeenCalled();
    click({});
    click({});
    expect(calls.double).toHaveBeenCalledTimes(1);
  });

  it('ignores presses outside the play area, but still reports hovering there', () => {
    press(el, 'pointerdown', -20, 10);
    press(el, 'pointerdown', -20, 10, { button: 2 });
    expect(input.dragging()).toBe(false);
    expect(calls.order).not.toHaveBeenCalled();
    press(el, 'pointermove', -20, 10);
    expect(calls.hover).toHaveBeenLastCalledWith({ x: -20, y: 10 }, false);
  });

  it('reports the pointer leaving the element', () => {
    press(el, 'pointermove', 10, 10);
    expect(calls.leave).not.toHaveBeenCalled();
    press(el, 'pointerleave', 10, 10);
    expect(calls.leave).toHaveBeenCalledOnce();
  });

  it('drops a drag once a pinch starts', () => {
    press(el, 'pointerdown', 10, 10);
    pinching = true;
    press(el, 'pointerdown', 80, 10);
    expect(input.dragging()).toBe(false);
    press(el, 'pointerup', 80, 10);
    expect(calls.select).not.toHaveBeenCalled();
  });

  it('blocks the context menu and stops listening once destroyed', () => {
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    el.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    input.destroy();
    press(el, 'pointerdown', 30, 20, { button: 2 });
    expect(calls.order).not.toHaveBeenCalled();
  });
});

describe('bindHotkeys', () => {
  it('runs the bound action for a key, in either case, unless disabled or with ctrl/meta', () => {
    const target = new EventTarget();
    const walk = vi.fn();
    let on = true;
    const unbind = bindHotkeys(
      { W: walk },
      () => on,
      target as unknown as Window
    );
    const key = (key: string, init: KeyboardEventInit = {}) =>
      target.dispatchEvent(new KeyboardEvent('keydown', { key, ...init }));
    key('w');
    key('W');
    key('w', { ctrlKey: true });
    key('w', { metaKey: true });
    key('x');
    expect(walk).toHaveBeenCalledTimes(2);
    on = false;
    key('w');
    expect(walk).toHaveBeenCalledTimes(2);
    on = true;
    unbind();
    key('w');
    expect(walk).toHaveBeenCalledTimes(2);
  });
});

describe('key chords', () => {
  const key = (init: KeyboardEventInit) =>
    new KeyboardEvent('keydown', { cancelable: true, ...init });

  it('names a press by its modifiers and its physical letter or digit', () => {
    expect(chordOf(key({ key: 'S', code: 'KeyS', ctrlKey: true }))).toBe(
      'ctrl+s'
    );
    expect(
      chordOf(key({ key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true }))
    ).toBe('ctrl+shift+s');
    expect(chordOf(key({ key: '!', code: 'Digit1', shiftKey: true }))).toBe(
      'shift+1'
    );
    expect(chordOf(key({ key: ' ', code: 'Space' }))).toBe('space');
    expect(chordOf(key({ key: 'F2', code: 'F2' }))).toBe('f2');
    expect(chordOf(key({ key: 'Backspace', ctrlKey: true }))).toBe(
      'ctrl+backspace'
    );
  });

  it('writes chords in one canonical order', () => {
    expect(normaliseChord('Shift+Ctrl+S')).toBe('ctrl+shift+s');
    expect(normaliseChord('ctrl++')).toBe('ctrl++');
  });

  it('fires on an exact modifier match only, and swallows the key', () => {
    const target = new EventTarget();
    const all = vi.fn();
    const visible = vi.fn();
    let on = true;
    const unbind = bindKeyChords(
      { 'ctrl+s': visible, 'ctrl+shift+s': all },
      () => on,
      target as unknown as Window
    );
    const press = (init: KeyboardEventInit) => {
      const e = key(init);
      target.dispatchEvent(e);
      return e;
    };
    expect(
      press({ key: 's', code: 'KeyS', ctrlKey: true }).defaultPrevented
    ).toBe(true);
    expect(visible).toHaveBeenCalledTimes(1);
    press({ key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true });
    expect(all).toHaveBeenCalledTimes(1);
    expect(visible).toHaveBeenCalledTimes(1);
    expect(press({ key: 's', code: 'KeyS' }).defaultPrevented).toBe(false);
    on = false;
    press({ key: 's', code: 'KeyS', ctrlKey: true });
    expect(visible).toHaveBeenCalledTimes(1);
    on = true;
    unbind();
    press({ key: 's', code: 'KeyS', ctrlKey: true });
    expect(visible).toHaveBeenCalledTimes(1);
  });
});
