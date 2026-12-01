import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

import { Scene } from './scene';
import { SceneManager } from './scene-manager';

const setup = (fadeMs = 100) => {
  const root = new Container();
  const m = new SceneManager(root, { width: 640, height: 480 }, fadeMs);
  // The cover is the manager's last child.
  const cover = root.children[1];
  return { m, cover };
};

describe('SceneManager', () => {
  it('fades the first scene in from black', () => {
    const { m, cover } = setup();
    const a = new Scene('a');
    m.show(a);
    expect(m.current).toBe(a);
    expect(cover.alpha).toBe(1);
    m.update(50);
    expect(cover.alpha).toBeCloseTo(0.5);
    m.update(50);
    expect(cover.alpha).toBe(0);
    expect(m.fading).toBe(false);
  });

  it('fades out, swaps and destroys the old scene, then fades in', () => {
    const { m, cover } = setup();
    const a = new Scene('a');
    const b = new Scene('b');
    m.show(a, { fade: false });
    m.show(b);
    expect(m.current).toBe(a);
    m.update(60);
    expect(cover.alpha).toBeCloseTo(0.6);
    expect(a.destroyed).toBe(false);
    m.update(60);
    expect(m.current).toBe(b);
    expect(a.destroyed).toBe(true);
    expect(cover.alpha).toBe(1);
    m.update(100);
    expect(cover.alpha).toBe(0);
  });

  it('keeps only the newest request made while fading out', () => {
    const { m } = setup();
    const a = new Scene('a');
    const b = new Scene('b');
    const c = new Scene('c');
    m.show(a, { fade: false });
    m.show(b);
    m.update(30);
    m.show(c);
    expect(b.destroyed).toBe(true);
    m.update(100);
    expect(m.current).toBe(c);
  });

  it('turns a fade-in around from where it is', () => {
    const { m, cover } = setup();
    const a = new Scene('a');
    const b = new Scene('b');
    m.show(a);
    m.update(70); // cover at 0.3
    m.show(b);
    m.update(30);
    expect(cover.alpha).toBeCloseTo(0.6);
    m.update(40);
    expect(m.current).toBe(b);
  });

  it('swaps at once without a fade, and clears with null', () => {
    const { m, cover } = setup();
    const a = new Scene('a');
    const b = new Scene('b');
    m.show(a, { fade: false });
    m.show(b, { fade: false });
    expect(a.destroyed).toBe(true);
    expect(m.current).toBe(b);
    expect(cover.alpha).toBe(0);
    m.show(null, { fade: false });
    expect(b.destroyed).toBe(true);
    expect(m.current).toBeNull();
  });

  it('fades to black and clears when shown null with a fade', () => {
    const { m, cover } = setup();
    const a = new Scene('a');
    m.show(a, { fade: false });
    m.show(null);
    m.update(100);
    expect(m.current).toBeNull();
    expect(cover.alpha).toBe(0);
    expect(m.fading).toBe(false);
  });

  it('passes keys to the current scene, but not while it fades out', () => {
    const { m } = setup();
    const a = new Scene('a');
    const k = vi.fn(() => true);
    a.onKey(k);
    m.show(a, { fade: false });
    const e = new KeyboardEvent('keydown', { key: 'Enter' });
    expect(m.key(e)).toBe(true);
    m.show(new Scene('b'));
    expect(m.key(e)).toBe(false);
    expect(k).toHaveBeenCalledTimes(1);
  });

  it('updates the current scene and reports changes', () => {
    const { m } = setup();
    const a = new Scene('a');
    const tick = vi.fn();
    a.onTick(tick);
    const changed = vi.fn();
    m.onChange(changed);
    m.show(a, { fade: false });
    m.update(16);
    expect(tick).toHaveBeenCalledWith(16);
    expect(changed).toHaveBeenCalledWith(a);
  });
});

describe('Scene', () => {
  it('offers keys to the newest handler first', () => {
    const s = new Scene();
    const order: string[] = [];
    s.onKey(() => {
      order.push('old');
      return true;
    });
    const remove = s.onKey(() => {
      order.push('new');
      return true;
    });
    s.key(new KeyboardEvent('keydown', { key: 'a' }));
    remove();
    s.key(new KeyboardEvent('keydown', { key: 'a' }));
    expect(order).toEqual(['new', 'old']);
  });

  it('performs named actions and runs clean-ups once on destroy', () => {
    const s = new Scene();
    const act = vi.fn();
    const clean = vi.fn();
    s.action('go', act);
    s.onDestroy(clean);
    expect(s.actions()).toEqual(['go']);
    expect(s.perform('go')).toBe(true);
    expect(s.perform('nope')).toBe(false);
    s.destroy();
    s.destroy();
    expect(act).toHaveBeenCalledOnce();
    expect(clean).toHaveBeenCalledOnce();
  });
});
