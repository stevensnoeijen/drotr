import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  ASSETS,
  assetUrl,
  loadAssetManifest,
  setAssetLanguage,
} from './assets';

describe('assetUrl', () => {
  afterEach(() => {
    setAssetLanguage('en');
    vi.unstubAllGlobals();
  });

  it('follows the asset language for localized assets only', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({ localized: { 'menu-0.png': ['en', 'nl'] } })
          )
        )
      )
    );
    await loadAssetManifest();
    expect(assetUrl('menu-0.png')).toBe(`${ASSETS}/en/menu-0.png`);
    setAssetLanguage('nl');
    expect(assetUrl('menu-0.png')).toBe(`${ASSETS}/nl/menu-0.png`);
    expect(assetUrl('maps/tirgo.map')).toBe(`${ASSETS}/shared/maps/tirgo.map`);
  });
});
