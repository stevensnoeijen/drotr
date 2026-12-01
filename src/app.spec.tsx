import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './app';

describe('App', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('says to run the asset pipeline when the decoded assets are missing', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('Not found', { status: 404 })))
    );
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.reject(new Error('no font'));
        }
      }
    );
    const host = document.createElement('div');
    const root = createRoot(host);
    await act(async () => root.render(<App />));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(host.textContent).toContain('npm run assets');
    act(() => root.unmount());
  });
});
