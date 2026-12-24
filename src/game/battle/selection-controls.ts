import type { Point } from '~/engine/grid/pathfinding';
import type { SelectModifiers } from '~/engine/input/pointer-input';
import type { SelectMode } from '~/engine/input/selection';

import type { Kind } from '../data/gamedata';
import { CELL_PX } from '../formats/map';
import type { BattleKeyActions } from './battle-keys';
import type { BattleEntity } from './entity';
import {
  addToSelection,
  type CellArea,
  centreOf,
  ControlGroups,
  type GroupInfo,
  invertSelection,
  MapPositions,
  soldiers,
  stepSoldier,
  visibleArea,
} from './selection-groups';

/**
 * What a click or drag box does with the selection, by the modifiers held at
 * the release (FUN_0044ba30 tests Shift first, at 0x44d22a for a box and
 * 0x44c464 for a click): neither replaces it (FUN_00457d60), Shift adds
 * (FUN_00457e90), Ctrl flips what is covered (FUN_00457fa0).
 */
export function selectModeFor({ shift, ctrl }: SelectModifiers): SelectMode {
  return shift ? 'add' : ctrl ? 'toggle' : 'replace';
}

export interface SelectionControlsDeps {
  /** Every unit on the field, either side. */
  units: () => Iterable<BattleEntity>;
  /** The world pixel at the camera's top-left corner. */
  cameraCorner: () => Point;
  /** The world pixel the camera looks at in the middle of the view. */
  cameraCentre: () => Point;
  centreOn: (p: Point) => void;
}

export interface SelectionControls extends BattleKeyActions {
  /**
   * Selects our units of a kind in view and deselects the rest (a
   * double-click). In view is what the "visible" hotkeys count so, or `area`.
   */
  pickKindInView(kind: Kind, area?: CellArea): void;
  /** Whether orders walk in formation, following one leader (SPACE or the panel toggles it). */
  formation(): boolean;
  /** Whether the camera follows the selection (TAB toggles it). */
  centreView(): boolean;
  /** The ten control groups for the panel, in digit order 0..9. */
  groupInfo(): GroupInfo[];
  /** Keeps the camera on the selection while "center view" is on; call once a frame. */
  follow(): void;
}

/**
 * Formation walking, kept for as long as the game runs: the EXE's flag
 * 0x492190 is a static that starts at 1 (off) and is written only by the two
 * toggles (0x44d41d, 0x44d52d), so a new or loaded battle finds it as the
 * last one left it.
 */
let formation = false;

/** The battle's selection hotkeys: control groups, visible selection, soldier stepping, saved views. */
export function createSelectionControls(
  deps: SelectionControlsDeps
): SelectionControls {
  const groups = new ControlGroups();
  const positions = new MapPositions();
  let visited: BattleEntity | undefined;
  let centreView = false;
  const chosen = () => soldiers(deps.units()).filter((u) => u.selected);
  const visible = () => {
    const c = deps.cameraCorner();
    return visibleArea({
      x: Math.floor(c.x / CELL_PX),
      y: Math.floor(c.y / CELL_PX),
    });
  };
  return {
    selectKind: (kind, everywhere) =>
      addToSelection(deps.units(), everywhere ? undefined : visible(), kind),
    pickKindInView(kind, area = visible()) {
      for (const u of deps.units()) u.selected = false;
      addToSelection(deps.units(), area, kind);
    },
    selectAll: () => addToSelection(deps.units()),
    selectVisible: () => addToSelection(deps.units(), visible()),
    groupInfo: () =>
      Array.from({ length: 10 }, (_, n) => groups.info(deps.units(), n)),
    assignGroup: (n) => groups.assign(n, chosen()),
    addGroupToSelection: (n) => groups.addToSelection(deps.units(), n),
    recallGroup: (n) => {
      groups.recall(deps.units(), n);
    },
    invertSelection: (everywhere) =>
      invertSelection(deps.units(), everywhere ? undefined : visible()),
    selectSoldier(dir) {
      const next = stepSoldier(deps.units(), visited, dir);
      if (!next) return;
      visited = next;
      // Same as clicking on it: it alone is selected.
      for (const u of deps.units()) u.selected = u === next;
    },
    centreOnSoldier(dir) {
      const next = stepSoldier(deps.units(), visited, dir);
      if (!next) return;
      visited = next;
      deps.centreOn(next.position!);
    },
    savePosition: (n) => positions.save(n, deps.cameraCentre()),
    recallPosition(n) {
      const at = positions.recall(n);
      if (at) deps.centreOn(at);
    },
    toggleCentreView() {
      centreView = !centreView;
    },
    toggleFormation() {
      formation = !formation;
    },
    formation: () => formation,
    centreView: () => centreView,
    follow() {
      const at = centreView ? centreOf(chosen()) : undefined;
      if (at) deps.centreOn(at);
    },
  };
}
