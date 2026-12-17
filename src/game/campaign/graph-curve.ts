/**
 * The smoothed curve of the council graph, as FUN_0041bed0 draws one series of the graph buffer (called per series by
 * FUN_0041cd60). The series is padded, run through a 20-entry kernel and drawn as short straight segments, ten per
 * point, with the line routine FUN_0041bd90.
 */

/** The smoothing kernel, 20 doubles at 0x46fb18, read through FUN_0041beb0 (the absolute index; 20 and up give 0). */
const KERNEL = [
  0.666, 0.657, 0.63, 0.59, 0.538, 0.479, 0.414, 0.348, 0.282, 0.221, 0.166,
  0.121, 0.085, 0.057, 0.036, 0.02, 0.01, 0.004, 0.001, 0,
];

const kernel = (i: number): number => {
  const a = Math.abs(i);
  return a < KERNEL.length ? KERNEL[a] : 0;
};

/** The box the series is drawn in: `x0`..`x1` over `n` points, `y0` the top and `y1` the bottom edge. */
export interface GraphBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface CurveSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** Sub-steps per point and window of points the kernel reaches over (FUN_0041bed0). */
const STEPS = 10;
const WINDOW = 5;

/**
 * The line segments FUN_0041bed0 draws for a series of `values` (point x is its index, as FUN_0043ebfb stores it).
 *
 * - negative values count as 0; y is scaled by (bottom - top) / highest value, or by (bottom - top) itself when every
 *   value is 0, and x steps (x1 - x0) / n (all O);
 * - the points are padded to five copies of the first point, then the points from the third on (the EXE's copy loop
 *   starts at index 2, so the second point never reaches the curve), then five copies of the last point;
 * - for each window of five padded points and each sub-step j in 0..9, a segment runs from sub-step j to j + 1, each
 *   end being the sum over the window's points m of kernel[|j + 10 (m - 2)|] times the point, with the coordinate
 *   truncated to a whole pixel.
 */
export const graphCurve = (values: number[], box: GraphBox): CurveSegment[] => {
  const n = values.length;
  if (n === 0) return [];
  const ys = values.map((v) => Math.max(0, v));
  const top = Math.max(ys[0], ...ys);
  const dx = (box.x1 - box.x0) / n;
  const yScale = top === 0 ? box.y1 - box.y0 : (box.y1 - box.y0) / top;

  const xs: number[] = [];
  const py: number[] = [];
  const push = (i: number) => {
    xs.push(i);
    py.push(ys[i]);
  };
  for (let k = 0; k < 5; k++) push(0);
  for (let i = 2; i < n; i++) push(i);
  for (let k = 0; k < 5; k++) push(n - 1);

  const sample = (w: number, offset: number): [number, number] => {
    let sx = 0;
    let sy = 0;
    for (let m = 0; m < WINDOW; m++) {
      const k = kernel(offset + STEPS * (m - 2));
      sx += k * xs[w + m];
      sy += k * py[w + m];
    }
    return [Math.trunc(box.x0 + dx * sx), Math.trunc(box.y1 - sy * yScale)];
  };

  const out: CurveSegment[] = [];
  for (let w = 0; w < n + 4; w++) {
    for (let j = 0; j < STEPS; j++) {
      const [x1, y1] = sample(w, j);
      const [x2, y2] = sample(w, j + 1);
      out.push({ x1, y1, x2, y2 });
    }
  }
  return out;
};
