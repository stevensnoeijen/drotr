import { describe, expect, it } from 'vitest';

import { graphCurve } from './graph-curve';

const box = { x0: 0, y0: 0, x1: 200, y1: 100 };

describe('graphCurve', () => {
  it('draws ten segments per window, n + 4 windows', () => {
    expect(graphCurve(Array(20).fill(1), box)).toHaveLength(240);
  });

  it('is empty for no points', () => {
    expect(graphCurve([], box)).toEqual([]);
  });

  it('lies flat at 0 (the bottom) for an all-zero series', () => {
    for (const s of graphCurve(Array(20).fill(0), box)) {
      expect(s.y1).toBe(100);
      expect(s.y2).toBe(100);
    }
  });

  it('starts at the kernel value of the original (hand-computed first segment)', () => {
    // 20 points, y = 0 except the first = 10 (max 10, scale 10, dx 10). Window 0, j = 0: points m = 0..4 are
    // [p0, p0, p0, p0, p0] with weights K[20] K[10] K[0] K[10] K[20] over y = 10 -> (2*0.166 + 0.666) * 10 = 9.98,
    // x = (0 * ...) = 0.
    const v = Array(20).fill(0);
    v[0] = 10;
    const first = graphCurve(v, box)[0];
    expect(first.x1).toBe(0);
    // 100 - 9.98 * 10 = 0.2 -> truncated to 0
    expect(first.y1).toBe(0);
    // j = 1: weights K[1] K[9] K[11] K[19] K[21] hold only for the 4 first padded copies of p0 and p0 (m=0..4 all p0):
    // K[|1-20|] K[|1-10|] K[1] K[11] K[21] = 0.001 + 0.221 + 0.657 + 0.121 + 0 = 1.0 -> y 0
    expect(first.y2).toBe(0);
  });

  it('sweeps each window backwards and meets the next window where it starts', () => {
    const v = [3, 8, 2, 9, 4, 4, 7, 1, 0, 5, 6, 2, 8, 3, 3, 9, 1, 4, 6, 7];
    const segs = graphCurve(v, box);
    for (let w = 0; w < v.length + 4; w++) {
      for (let j = 1; j < 10; j++) {
        expect(segs[w * 10 + j].x1).toBe(segs[w * 10 + j - 1].x2);
        expect(segs[w * 10 + j].y1).toBe(segs[w * 10 + j - 1].y2);
      }
      if (w > 0) {
        // the end of window w is the start of window w - 1
        expect(segs[w * 10 + 9].x2).toBe(segs[(w - 1) * 10].x1);
        expect(segs[w * 10 + 9].y2).toBe(segs[(w - 1) * 10].y1);
      }
    }
  });

  it('treats negative points as 0', () => {
    const a = graphCurve([-5, 2, 4, 1], box);
    const b = graphCurve([0, 2, 4, 1], box);
    expect(a).toEqual(b);
  });
});
