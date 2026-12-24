import { describe, expect, it } from 'vitest';

import { testUnit } from '~/test/unit-fixtures';

import type { Kind } from '../data/gamedata';
import { CELL_PX } from '../formats/map';
import type { BattleEntity } from './entity';
import {
  addToSelection,
  centreOf,
  ControlGroups,
  invertSelection,
  MapPositions,
  stepSoldier,
  cellsUnder,
  visibleArea,
} from './selection-groups';

const px = (c: number) => c * CELL_PX + CELL_PX / 2;
const unit = (
  kind: Kind,
  cx: number,
  cy: number,
  extra: Partial<BattleEntity> = {},
  side: 0 | 1 = 0
): BattleEntity => ({ ...testUnit(side, px(cx), px(cy)), kind, ...extra });
const picked = (units: BattleEntity[]) => units.map((u) => !!u.selected);

describe('addToSelection', () => {
  const make = () => [
    unit(0, 5, 5),
    unit(1, 60, 60, { selected: true }),
    unit(1, 60, 61),
    unit(1, 6, 5, { dying: 0 }),
    unit(1, 7, 5, {}, 1),
  ];

  it('selects all our living units and keeps the selection', () => {
    const units = make();
    addToSelection(units);
    expect(picked(units)).toEqual([true, true, true, false, false]);
  });

  it('only adds those inside an area, deselecting nothing outside it', () => {
    const units = make();
    addToSelection(units, visibleArea({ x: 0, y: 0 }));
    expect(picked(units)).toEqual([true, true, false, false, false]);
  });

  it('only adds the kind asked for, keeping other kinds as they were', () => {
    const units = make();
    units[0].selected = true;
    addToSelection(units, undefined, 1);
    expect(picked(units)).toEqual([true, true, true, false, false]);
    units[0].selected = false;
    addToSelection(units, undefined, 1);
    expect(picked(units)).toEqual([false, true, true, false, false]);
  });

  it('counts the visible area with its edges excluded', () => {
    const area = visibleArea({ x: 10, y: 10 });
    expect(area).toEqual({ x0: 8, y0: 8, x1: 36, y1: 36 });
    const units = [
      unit(0, 8, 20), // on the edge: out
      unit(0, 9, 20),
      unit(0, 35, 35),
      unit(0, 36, 20), // on the edge: out
      unit(0, 20, 8), // on the edge: out
    ];
    addToSelection(units, area, 0);
    expect(picked(units)).toEqual([false, true, true, false, false]);
  });

  it('counts every cell a view of any size covers, also in part', () => {
    const area = cellsUnder({ x: 205, y: 200, width: 400, height: 1000 });
    const units = [
      unit(0, 9, 20),
      unit(0, 10, 10),
      unit(0, 30, 59),
      unit(0, 31, 20),
      unit(0, 20, 60),
    ];
    addToSelection(units, area, 0);
    expect(picked(units)).toEqual([false, true, true, false, false]);
  });
});

describe('invertSelection', () => {
  it('swaps selected and unselected, leaving the dead and the enemy alone', () => {
    const units = [
      unit(0, 1, 1, { selected: true }),
      unit(0, 2, 1),
      unit(0, 3, 1, { dying: 0 }),
      unit(0, 4, 1, {}, 1),
    ];
    invertSelection(units);
    expect(picked(units)).toEqual([false, true, false, false]);
  });

  it('only flips those inside an area, keeping the others as they were', () => {
    const units = [
      unit(0, 5, 5, { selected: true }),
      unit(0, 6, 5),
      unit(0, 60, 60, { selected: true }),
      unit(0, 61, 60),
    ];
    invertSelection(units, visibleArea({ x: 0, y: 0 }));
    expect(picked(units)).toEqual([false, true, true, false]);
  });
});

describe('stepSoldier', () => {
  const units = [
    unit(0, 1, 1),
    unit(0, 2, 1, { dying: 0 }),
    unit(0, 3, 1),
    unit(0, 4, 1, {}, 1),
  ];

  it('starts at the first going forward and the last going back', () => {
    expect(stepSoldier(units, undefined, 1)).toBe(units[0]);
    expect(stepSoldier(units, undefined, -1)).toBe(units[2]);
  });

  it('skips the dead and the enemy, and wraps round', () => {
    expect(stepSoldier(units, units[0], 1)).toBe(units[2]);
    expect(stepSoldier(units, units[2], 1)).toBe(units[0]);
    expect(stepSoldier(units, units[0], -1)).toBe(units[2]);
  });

  it('restarts from the end when the last soldier visited died', () => {
    expect(stepSoldier(units, units[1], 1)).toBe(units[0]);
  });

  it('finds nobody on an empty field', () => {
    expect(stepSoldier([], undefined, 1)).toBeUndefined();
  });
});

describe('ControlGroups', () => {
  it('assigns and recalls a group, dropping the dead', () => {
    const [a, b, c] = [unit(0, 1, 1), unit(0, 2, 1), unit(0, 3, 1)];
    const units = [a, b, c];
    const groups = new ControlGroups();
    groups.assign(1, [a, b]);
    groups.assign(2, [c]);
    expect(groups.recall(units, 1)).toEqual([a, b]);
    expect(picked(units)).toEqual([true, true, false]);
    a.dying = 0;
    expect(groups.recall(units, 1)).toEqual([b]);
    expect(picked(units)).toEqual([false, true, false]);
    expect(groups.recall(units, 2)).toEqual([c]);
  });

  it("reports a group's living count and whether the selection is exactly it", () => {
    const [a, b, c] = [unit(0, 1, 1), unit(0, 2, 1), unit(0, 3, 1)];
    const units = [a, b, c];
    const groups = new ControlGroups();
    groups.assign(1, [a, b]);
    expect(groups.info(units, 1)).toEqual({ count: 2, active: false });
    a.selected = b.selected = true;
    expect(groups.info(units, 1)).toEqual({ count: 2, active: true });
    c.selected = true;
    expect(groups.info(units, 1).active).toBe(false);
    c.selected = false;
    b.dying = 0;
    expect(groups.info(units, 1)).toEqual({ count: 1, active: true });
    a.dying = 0;
    expect(groups.info(units, 1)).toEqual({ count: 0, active: false });
    expect(groups.info(units, 5)).toEqual({ count: 0, active: false });
  });

  it('assigning replaces the group', () => {
    const [a, b] = [unit(0, 1, 1), unit(0, 2, 1)];
    const groups = new ControlGroups();
    groups.assign(0, [a]);
    groups.assign(0, [b]);
    expect(groups.recall([a, b], 0)).toEqual([b]);
  });

  it('adds a group to the selection without changing the group', () => {
    const [a, b, c] = [unit(0, 1, 1), unit(0, 2, 1), unit(0, 3, 1)];
    const units = [a, b, c];
    const groups = new ControlGroups();
    groups.assign(1, [a, b]);
    b.dying = 0;
    c.selected = true;
    groups.addToSelection(units, 1);
    expect(picked(units)).toEqual([true, false, true]);
    groups.addToSelection(units, 7);
    expect(picked(units)).toEqual([true, false, true]);
    expect(groups.recall(units, 1)).toEqual([a]);
  });

  it('leaves the selection alone for an unset or emptied group', () => {
    const [a, b] = [unit(0, 1, 1, { selected: true }), unit(0, 2, 1)];
    const groups = new ControlGroups();
    expect(groups.recall([a, b], 5)).toEqual([a]);
    groups.assign(5, [b]);
    b.dying = 0;
    expect(groups.recall([a, b], 5)).toEqual([a]);
    expect(a.selected).toBe(true);
  });
});

describe('MapPositions and centreOf', () => {
  it('remembers positions by slot', () => {
    const p = new MapPositions();
    const at = { x: 1, y: 2 };
    p.save(2, at);
    at.x = 99;
    expect(p.recall(2)).toEqual({ x: 1, y: 2 });
    expect(p.recall(3)).toBeUndefined();
  });

  it('averages unit positions', () => {
    expect(centreOf([])).toBeUndefined();
    expect(centreOf([unit(0, 0, 0), unit(0, 2, 4)])).toEqual({
      x: px(1),
      y: px(2),
    });
  });
});
