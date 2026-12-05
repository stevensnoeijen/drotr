import type { Point } from '~/engine/grid/pathfinding';

import { CELL_PX } from '../formats/map';
import type { BattleKeyActions } from './battle-keys';
import type { BattleEntity } from './entity';
import {
  centreOf,
  ControlGroups,
  invertSelection,
  MapPositions,
  selectKind,
  soldiers,
  stepSoldier,
  visibleArea,
} from './selection-groups';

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
  /** Whether orders walk in formation (SPACE toggles it). */
  formation(): boolean;
  /** Whether the camera follows the selection (TAB toggles it). */
  centreView(): boolean;
  /** Keeps the camera on the selection while "center view" is on; call once a frame. */
  follow(): void;
}

/** The battle's selection hotkeys: control groups, visible selection, soldier stepping, saved views. */
export function createSelectionControls(
  deps: SelectionControlsDeps
): SelectionControls {
  const groups = new ControlGroups();
  const positions = new MapPositions();
  let visited: BattleEntity | undefined;
  let formation = true;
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
    selectKind: (kind, everywhere) => {
      selectKind(deps.units(), kind, everywhere ? undefined : visible());
    },
    assignGroup: (n) => groups.assign(n, chosen()),
    addToGroup: (n) => groups.add(n, chosen()),
    recallGroup: (n) => {
      groups.recall(deps.units(), n);
    },
    invertSelection: () => {
      invertSelection(deps.units());
    },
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
