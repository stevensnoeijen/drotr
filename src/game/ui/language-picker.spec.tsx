import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { currentLanguage, setLanguage, storedLanguage } from '../i18n';
import { LanguagePicker } from './language-picker';

describe('LanguagePicker', () => {
  afterEach(async () => {
    await setLanguage('en');
    localStorage.clear();
  });

  it('lists every language by its own name and switches to the one picked', async () => {
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<LanguagePicker />));
    const nl = host.querySelector('[data-testid="language-nl"]')!;
    expect(host.textContent).toBe('EnglishNederlands');
    expect(nl.getAttribute('aria-checked')).toBe('false');

    await act(async () => {
      nl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      // the Dutch catalog loads first
      await vi.waitFor(() => expect(currentLanguage()).toBe('nl'));
    });
    expect(nl.getAttribute('aria-checked')).toBe('true');
    expect(storedLanguage()).toBe('nl');
    act(() => root.unmount());
  });
});
