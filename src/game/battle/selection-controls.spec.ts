import { describe, expect, it } from 'vitest';

import { testUnit } from '~/test/unit-fixtures';

import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import { createSelectionControls, selectModeFor } from './selection-controls';

describe('selectModeFor', () => {
  it('replaces with no modifier, adds with Shift and toggles with Ctrl, Shift first', () => {
    expect(selectModeFor({ shift: false, ctrl: false })).toBe('replace');
    expect(selectModeFor({ shift: true, ctrl: false })).toBe('add');
    expect(selectModeFor({ shift: false, ctrl: true })).toBe('toggle');
    expect(selectModeFor({ shift: true, ctrl: true })).toBe('add');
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

  it('adds a kind in view, or everywhere, to the selection', () => {
    const { units, controls, moveCamera } = setup();
    controls.selectKind(0, false);
    expect(units.map((u) => !!u.selected)).toEqual([true, true, false]);
    moveCamera({ x: 55 * CELL_PX, y: 55 * CELL_PX });
    controls.selectKind(0, false);
    expect(units.every((u) => u.selected)).toBe(true);
    for (const u of units) u.selected = false;
    controls.selectKind(0, true);
    expect(units.every((u) => u.selected)).toBe(true);
  });

  it('replaces the selection with the kind in view on a double-click', () => {
    const { units, controls } = setup();
    units[1].kind = 1;
    units[1].selected = true;
    units[2].selected = true;
    controls.pickKindInView(0);
    expect(units.map((u) => !!u.selected)).toEqual([true, false, false]);
    controls.pickKindInView(0, { x0: -1, y0: -1, x1: 128, y1: 128 });
    expect(units.map((u) => !!u.selected)).toEqual([true, false, true]);
  });

  it('adds everything with select all, keeping enemy and dying units out', () => {
    const { units, controls } = setup();
    units[2].selected = true;
    units.push(
      { ...testUnit(0, px(7), px(5)), kind: 0, dying: 0 },
      { ...testUnit(1, px(8), px(5)), kind: 0 }
    );
    controls.selectAll();
    expect(units.map((u) => !!u.selected)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('adds what is in view, edges excluded, and keeps what was selected elsewhere', () => {
    const { units, controls } = setup();
    units[2].selected = true;
    units.push(
      { ...testUnit(0, px(26), px(5)), kind: 0 },
      { ...testUnit(1, px(8), px(5)), kind: 0 }
    );
    controls.selectVisible();
    expect(units.map((u) => !!u.selected)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
  });

  it('inverts the units in view, or all of them', () => {
    const { units, controls } = setup();
    units[2].selected = true;
    controls.invertSelection(false);
    expect(units.map((u) => !!u.selected)).toEqual([true, true, true]);
    controls.invertSelection(true);
    expect(units.some((u) => u.selected)).toBe(false);
  });

  it('adds a control group to the selection', () => {
    const { units, controls } = setup();
    units[0].selected = true;
    controls.assignGroup(1);
    units[0].selected = false;
    units[2].selected = true;
    controls.addGroupToSelection(1);
    expect(units.map((u) => !!u.selected)).toEqual([true, false, true]);
  });

  it('recalls a control group and steps through the soldiers one at a time', () => {
    const { units, controls } = setup();
    units[0].selected = true;
    units[2].selected = true;
    controls.assignGroup(1);
    controls.invertSelection(true);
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

  it('starts with formation walking off and keeps the setting from one battle to the next (0x492190)', () => {
    const first = setup().controls;
    expect(first.formation()).toBe(false);
    first.toggleFormation();
    expect(first.formation()).toBe(true);
    const second = setup().controls;
    expect(second.formation()).toBe(true);
    second.toggleFormation();
    expect(setup().controls.formation()).toBe(false);
  });

  it('follows the selection while centre view is on', () => {
    const { units, controls, centredOn } = setup();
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
