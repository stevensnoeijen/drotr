import { describe, expect, it } from 'vitest';

import { Fog, FogGrid } from './fog';

describe('FogGrid', () => {
  it('fills every tile and counts it as a change', () => {
    const fog = new FogGrid(4);
    fog.fill(Fog.Known);
    expect([...fog.cells].every((c) => c === Fog.Known)).toBe(true);
    expect(fog.version).toBe(1);
  });

  it('explores only unexplored tiles in a disc and counts a change', () => {
    const fog = new FogGrid(9);
    fog.reveal(4, 4, 0);
    const v = fog.version;
    expect(fog.explore(4, 4, 2)).toBe(true);
    expect(fog.version).toBe(v + 1);
    expect(fog.at(4, 4)).toBe(Fog.Seen);
    expect(fog.at(4, 2)).toBe(Fog.Known);
    expect(fog.at(6, 4)).toBe(Fog.Known);
    expect(fog.at(6, 6)).toBe(Fog.Unexplored);
    expect(fog.explore(4, 4, 2)).toBe(false);
    expect(fog.version).toBe(v + 1);
  });

  it('turns tiles in sight into known land and leaves the rest', () => {
    const fog = new FogGrid(8);
    fog.reveal(2, 2, 1);
    const v = fog.version;
    fog.fadeSight();
    expect(fog.at(2, 2)).toBe(Fog.Known);
    expect(fog.at(3, 2)).toBe(Fog.Known);
    expect(fog.at(6, 6)).toBe(Fog.Unexplored);
    expect([...fog.cells]).not.toContain(Fog.Seen);
    expect(fog.version).toBe(v + 1);
    fog.fadeSight();
    expect(fog.version).toBe(v + 1);
  });

  it('clones into a grid of its own', () => {
    const fog = new FogGrid(4);
    fog.reveal(1, 1, 0);
    const c = fog.clone();
    expect(c.at(1, 1)).toBe(Fog.Seen);
    c.fill(Fog.Known);
    expect(fog.at(1, 1)).toBe(Fog.Seen);
    expect(fog.at(0, 0)).toBe(Fog.Unexplored);
  });

  it('encodes as runs and loads them back', () => {
    const fog = new FogGrid(128);
    fog.reveal(30, 40, 6);
    fog.fadeSight();
    fog.reveal(100, 10, 3);
    const runs = fog.encodeRuns();
    const back = new FogGrid(128, Fog.Known);
    back.loadRuns(runs);
    expect(back.cells).toEqual(fog.cells);
    expect(runs.length).toBeLessThan(1000);
  });

  it('writes a whole grid of one level as a single run', () => {
    expect(new FogGrid(128, Fog.Known).encodeRuns()).toBe('1cn4');
    expect(new FogGrid(2, Fog.Unexplored).encodeRuns()).toBe('24');
  });

  it('cuts runs past the end, keeps tiles past the last run and skips bad runs', () => {
    const fog = new FogGrid(2, Fog.Unexplored);
    fog.loadRuns('1z');
    expect([...fog.cells]).toEqual([1, 1, 1, 1]);
    fog.fill(Fog.Unexplored);
    fog.loadRuns('01,x3,30,5,12');
    expect([...fog.cells]).toEqual([0, 1, 1, 2]);
  });
});
