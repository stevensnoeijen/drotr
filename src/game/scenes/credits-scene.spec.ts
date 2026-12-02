import { Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';
import type { GameData } from '../data/gamedata';
import { END_LINE, LINE_H, TICK_MS } from './credits-font';
import { creditsScene } from './credits-scene';

const art = { texture: () => Texture.EMPTY } as unknown as Art;
const gd = {
  text: { credits: Array.from({ length: 194 }, (_, i) => `Line ${i}`) },
} as unknown as GameData;

describe('creditsScene', () => {
  it('keeps only the lines in view', () => {
    const s = creditsScene({ art, gd, onClose: vi.fn() });
    const text = s.view.children[1];
    expect(text.children.length).toBe(21);
    s.update(TICK_MS * LINE_H * 5);
    expect(text.children.length).toBe(21);
    s.destroy();
  });

  it('closes once, on a skip key or when the last line has gone', () => {
    const onClose = vi.fn();
    const s = creditsScene({ art, gd, onClose });
    expect(s.key(new KeyboardEvent('keydown', { key: 'a' }))).toBe(false);
    expect(s.key(new KeyboardEvent('keydown', { key: 'Enter' }))).toBe(true);
    s.update(TICK_MS * LINE_H * END_LINE);
    expect(onClose).toHaveBeenCalledOnce();
    s.destroy();

    const ends = vi.fn();
    const t = creditsScene({ art, gd, onClose: ends });
    t.update(TICK_MS * LINE_H * END_LINE - TICK_MS);
    expect(ends).not.toHaveBeenCalled();
    t.update(TICK_MS);
    expect(ends).toHaveBeenCalledOnce();
    t.destroy();
  });
});
