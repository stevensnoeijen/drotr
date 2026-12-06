import { describe, expect, it } from 'vitest';

import { resolveAssetPath } from './asset-manifest';

describe('resolveAssetPath', () => {
  const manifest = {
    localized: {
      'menu-0.png': ['en', 'nl'],
      'cinema/x.webm': ['nl'],
    },
  };

  it('uses the language’s own copy of a localized asset', () => {
    expect(resolveAssetPath(manifest, 'nl', 'menu-0.png')).toBe(
      'nl/menu-0.png'
    );
    expect(resolveAssetPath(manifest, 'en', 'menu-0.png')).toBe(
      'en/menu-0.png'
    );
  });

  it('falls back to English for a language without its own copy', () => {
    expect(resolveAssetPath(manifest, 'de', 'menu-0.png')).toBe(
      'en/menu-0.png'
    );
  });

  it('uses shared/ for assets that are not localized', () => {
    expect(resolveAssetPath(manifest, 'nl', 'maps/fagaras.map')).toBe(
      'shared/maps/fagaras.map'
    );
    expect(resolveAssetPath(manifest, 'en', 'cinema/x.webm')).toBe(
      'shared/cinema/x.webm'
    );
  });
});
