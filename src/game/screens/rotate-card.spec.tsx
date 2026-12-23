import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import type { Art } from '../data/assets';

import { setLanguage } from '../i18n';
import { RotateCard, rotateText, ROTATE_TEXT } from './rotate-card';

// The scroll's art is stubbed: only its text, picker and button are checked.
vi.mock('../ui/art-image', () => ({
  ArtImage: () => <i data-testid="art" />,
}));

describe('the rotate card text', () => {
  it('reads the language, with English as the fallback', () => {
    expect(rotateText('nl').title).toBe(ROTATE_TEXT.nl.title);
    expect(rotateText('xx')).toBe(ROTATE_TEXT.en);
    expect(rotateText(undefined)).toBe(ROTATE_TEXT.en);
  });
  it('has the same fields in every language', () => {
    for (const t of Object.values(ROTATE_TEXT))
      expect(Object.keys(t).sort()).toEqual(Object.keys(ROTATE_TEXT.en).sort());
  });
  it('shows the title and the language picker', async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    await setLanguage('en');
    const el = document.createElement('div');
    document.body.append(el);
    const root = createRoot(el);
    await act(async () => root.render(<RotateCard art={{} as Art} />));
    expect(
      el.querySelector(`[data-text^="${ROTATE_TEXT.en.title}"]`)
    ).not.toBeNull();
    expect(el.querySelector('[data-testid="language-picker"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="art"]').length).toBe(2);
    await act(async () => root.unmount());
    el.remove();
  });
});
