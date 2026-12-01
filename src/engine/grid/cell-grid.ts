/**
 * A square grid of 32-bit flag words, one per cell. Cells are stored
 * column-major (`cells[x * size + y]`), so a map whose cell block uses that
 * order can be wrapped without copying.
 *
 * What the bits mean is up to the game; the grid only stores and tests them.
 */
export interface CellGrid {
  /** Cells per side. */
  readonly size: number;
  readonly cells: Uint32Array;
}

/** A grid of `size` x `size` cells, all flags clear unless `cells` is given. */
export function createCellGrid(
  size: number,
  cells: Uint32Array = new Uint32Array(size * size)
): CellGrid {
  if (cells.length !== size * size) {
    throw new RangeError(
      `a ${size}x${size} grid needs ${size * size} cells, got ${cells.length}`
    );
  }
  return { size, cells };
}

/** Whether (x, y) lies inside the grid. */
export const inGrid = (grid: CellGrid, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < grid.size && y < grid.size;

/** Index of (x, y) in `cells`; only meaningful inside the grid. */
export const cellIndex = (grid: CellGrid, x: number, y: number): number =>
  x * grid.size + y;

/** The flags of a cell; 0 outside the grid. */
export const flagsAt = (grid: CellGrid, x: number, y: number): number =>
  inGrid(grid, x, y) ? grid.cells[cellIndex(grid, x, y)] : 0;

/** Whether any bit of `mask` is set on the cell (never outside the grid). */
export const hasAnyFlag = (
  grid: CellGrid,
  x: number,
  y: number,
  mask: number
): boolean => (flagsAt(grid, x, y) & mask) !== 0;

/** Sets (`on`) or clears the bits of `mask` on a cell; ignores cells outside the grid. */
export function setFlags(
  grid: CellGrid,
  x: number,
  y: number,
  mask: number,
  on: boolean
): void {
  if (!inGrid(grid, x, y)) return;
  const i = cellIndex(grid, x, y);
  grid.cells[i] = on ? grid.cells[i] | mask : grid.cells[i] & ~mask;
}
