import { describe, expect, it } from 'vitest';

import { ButtonModel, matchesHotkey } from './art-button';

describe('ButtonModel', () => {
  it('shows normal, hover and pressed', () => {
    const b = new ButtonModel();
    expect(b.frame).toBe('normal');
    b.enter();
    expect(b.frame).toBe('hover');
    b.press();
    expect(b.frame).toBe('pressed');
    // Sliding off while held shows normal; back on shows pressed again.
    b.leave();
    expect(b.frame).toBe('normal');
    b.enter();
    expect(b.frame).toBe('pressed');
  });

  it('clicks on a release over the button after a press on it', () => {
    const b = new ButtonModel();
    b.enter();
    expect(b.release()).toBe(false); // no press first
    b.press();
    expect(b.release()).toBe(true);
    expect(b.frame).toBe('hover');
  });

  it('does not click when released outside', () => {
    const b = new ButtonModel();
    b.enter();
    b.press();
    b.leave();
    expect(b.release(false)).toBe(false);
  });

  it('ignores presses and clicks while disabled', () => {
    const b = new ButtonModel();
    b.enter();
    b.press();
    b.setDisabled(true);
    expect(b.frame).toBe('disabled');
    expect(b.release()).toBe(false);
    b.press();
    expect(b.down).toBe(false);
  });
});

describe('matchesHotkey', () => {
  it('matches letters in either case and named keys exactly', () => {
    expect(matchesHotkey('W', 'w')).toBe(true);
    expect(matchesHotkey('w', 'W')).toBe(true);
    expect(matchesHotkey('Enter', 'Enter')).toBe(true);
    expect(matchesHotkey('W', 'A')).toBe(false);
    expect(matchesHotkey(undefined, 'w')).toBe(false);
  });
});
