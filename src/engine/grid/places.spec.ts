import { describe, expect, it } from 'vitest';

import { cellKey, fitsBlock, placesNear, walkOrder } from './places';

const SIZE = 32;

/**
 * A grid drawn as text, `#` for a wall: row y is line y, cell x is
 * character x. Anything outside the drawing is open.
 */
const drawn = (...rows: string[]) => {
  return (x: number, y: number) => rows[y]?.[x] !== '#';
};

/**
 * A courtyard: walls round cells x 2..8, y 2..6, with a one-cell gate at
 * (5, 7). From (4, 4) the cell (0, 4) outside its left wall is 4 cells off
 * as the crow flies but 13 steps away through the gate.
 */
const yard = drawn(
  '..........',
  '.#########',
  '.#.......#',
  '.#.......#',
  '.#.......#',
  '.#.......#',
  '.#.......#',
  '.####.####',
  '..........'
);
const inYard = (c: { x: number; y: number }) =>
  c.x >= 2 && c.x <= 8 && c.y >= 2 && c.y <= 6;

describe('walkOrder', () => {
  it('lists cells by fewest steps walked, not as the crow flies', () => {
    const { cells, steps } = walkOrder(yard, SIZE, { x: 4, y: 4 }, 400);
    expect(cells[0]).toEqual({ x: 4, y: 4 });
    expect(steps[0]).toBe(0);
    expect(steps).toEqual([...steps].sort((a, b) => a - b));
    const behind = cells.findIndex((c) => c.x === 0 && c.y === 4);
    expect(steps[behind]).toBe(13);
    const yardCells = cells.filter(inYard);
    expect(yardCells).toHaveLength(35);
    expect(cells.indexOf(yardCells[34])).toBeLessThan(behind);
  });

  it('stops at the step limit and is empty from a wall', () => {
    const { steps } = walkOrder(yard, SIZE, { x: 4, y: 4 }, undefined, 1);
    expect(steps).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(walkOrder(yard, SIZE, { x: 1, y: 1 }).cells).toEqual([]);
  });

  it('does not cut past a wall corner', () => {
    const corner = drawn('.#', '#.');
    expect(walkOrder(corner, 2, { x: 0, y: 0 }).cells).toEqual([
      { x: 0, y: 0 },
    ]);
  });
});

describe('fitsBlock', () => {
  it('takes a block only on open cells inside the grid', () => {
    const fits = fitsBlock(yard, SIZE, 2);
    expect(fits(2, 2)).toBe(true);
    expect(fits(1, 2)).toBe(false);
    expect(fits(8, 2)).toBe(false);
    expect(fits(SIZE - 1, 20)).toBe(false);
  });
});

describe('placesNear', () => {
  it('fills the space of the click before cells behind its wall', () => {
    const places = placesNear(yard, SIZE, { x: 4, y: 4 }, Array(20).fill(1));
    expect(places[0]).toEqual({ x: 4, y: 4 });
    expect(places.every((p) => p && inYard(p))).toBe(true);
    expect(new Set(places.map((p) => `${p!.x},${p!.y}`)).size).toBe(20);
  });

  it('spills out of the gate once the space is full', () => {
    const places = placesNear(yard, SIZE, { x: 4, y: 4 }, Array(37).fill(1));
    const out = places.filter((p) => p && !inYard(p));
    expect(out).toHaveLength(2);
    expect(out).toContainEqual({ x: 5, y: 7 });
    for (const p of out) expect(p!.y).toBeGreaterThanOrEqual(7);
  });

  it('keeps clear of taken cells', () => {
    const taken = new Set([cellKey(SIZE, 4, 4)]);
    const [p] = placesNear(yard, SIZE, { x: 4, y: 4 }, [1], { taken });
    expect(p).not.toEqual({ x: 4, y: 4 });
    expect(Math.max(Math.abs(p!.x - 4), Math.abs(p!.y - 4))).toBe(1);
  });

  it('gives a 2x2 unit a block of free cells, in the order given', () => {
    const [small, big] = placesNear(yard, SIZE, { x: 4, y: 4 }, [1, 2]);
    expect(small).toEqual({ x: 4, y: 4 });
    // The big one is on none of the small one's cells.
    expect(big!.x <= 4 && big!.x >= 3 && big!.y <= 4 && big!.y >= 3).toBe(
      false
    );
    expect(placesNear(yard, SIZE, { x: 4, y: 4 }, [2, 1])[0]).toEqual({
      x: 4,
      y: 4,
    });
  });

  it('does not place a 2x2 unit where it only gets through a narrow gap', () => {
    // Two halves of a 9 x 9 grid joined by a one-cell gap at (4, 4); the
    // left half is full.
    const split = (x: number, y: number) => x !== 4 || y === 4;
    const full = new Set<number>();
    for (let y = 0; y < 9; y++) {
      for (let x = 0; x < 4; x++) full.add(cellKey(9, x, y));
    }
    const start = { x: 3, y: 4 };
    expect(placesNear(split, 9, start, [1], { taken: full })).toEqual([
      { x: 4, y: 4 },
    ]);
    expect(placesNear(split, 9, start, [2], { taken: full })).toEqual([null]);
  });

  it('fills from the far side of where the group comes in', () => {
    // The group comes in through the gate at (5, 7), from below.
    const approach = [
      { x: 5, y: 9 },
      { x: 5, y: 8 },
      { x: 5, y: 7 },
      { x: 5, y: 6 },
      { x: 5, y: 5 },
      { x: 4, y: 4 },
    ];
    const places = placesNear(yard, SIZE, { x: 4, y: 4 }, Array(9).fill(1), {
      approach,
    });
    // The same cells as without the approach...
    const plain = placesNear(yard, SIZE, { x: 4, y: 4 }, Array(9).fill(1));
    const keys = (ps: typeof places) => ps.map((p) => `${p!.x},${p!.y}`).sort();
    expect(keys(places)).toEqual(keys(plain));
    // ...handed out from the top row, furthest from the gate, down.
    expect(places[0]!.y).toBe(3);
    expect(places.at(-1)!.y).toBe(5);
    const ys = places.map((p) => p!.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
  });

  it('places big units last, where they can still walk in past the crowd', () => {
    // A wide yard, entered from below through a gate two cells wide.
    const wide = drawn(
      '................',
      '.##############.',
      '.#............#.',
      '.#............#.',
      '.#............#.',
      '.#............#.',
      '.#............#.',
      '.#............#.',
      '.######..######.'
    );
    const approach = [
      { x: 7, y: 11 },
      { x: 7, y: 10 },
      { x: 7, y: 9 },
      { x: 7, y: 8 },
      { x: 7, y: 7 },
      { x: 7, y: 6 },
      { x: 7, y: 5 },
    ];
    // Knights given first, among the swordsmen, as they arrive.
    const footprints = [2, 2, ...Array<number>(30).fill(1), 2];
    const places = placesNear(wide, SIZE, { x: 7, y: 5 }, footprints, {
      approach,
    });
    expect(places.every(Boolean)).toBe(true);
    footprints.forEach((n, i) => {
      if (n === 1) return;
      // With the swordsmen in their places, a 2x2 unit can still walk from
      // the gate to the knight's place: it is no hole inside the crowd.
      const others = new Set<number>();
      places.forEach((p, j) => {
        if (footprints[j] > 1) return;
        for (let dy = 0; dy < footprints[j]; dy++) {
          for (let dx = 0; dx < footprints[j]; dx++) {
            others.add(cellKey(SIZE, p!.x + dx, p!.y + dy));
          }
        }
      });
      const fits = fitsBlock(
        (x, y) => wide(x, y) && !others.has(cellKey(SIZE, x, y)),
        SIZE,
        2
      );
      const walked = walkOrder(fits, SIZE, { x: 7, y: 8 }, 4096, Infinity);
      const p = places[i]!;
      expect(walked.cells.some((c) => c.x === p.x && c.y === p.y)).toBe(true);
    });
  });

  it('gives null where nothing is free', () => {
    const cell = drawn('###', '#.#', '###');
    expect(placesNear(cell, SIZE, { x: 1, y: 1 }, [1, 1])).toEqual([
      { x: 1, y: 1 },
      null,
    ]);
    expect(placesNear(cell, SIZE, { x: 0, y: 0 }, [1])).toEqual([null]);
  });
});
