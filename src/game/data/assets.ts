import { ArtLibrary } from '~/engine/assets/art-library';

import {
  FALLBACK_LANGUAGE,
  resolveAssetPath,
  type AssetManifest,
} from './asset-manifest';

/** Where `npm run assets` puts the decoded CD data, under the app's base URL. */
export const ASSETS = `${import.meta.env.BASE_URL}assets`;

/**
 * The language the localized assets are loaded in. Only English for now;
 * the other releases' assets are built and committed, but not chosen yet.
 */
const language = FALLBACK_LANGUAGE;

let manifest: AssetManifest = { localized: {} };

/** Loads `manifest.json`; call before any `assetUrl`, so localized assets resolve. */
export async function loadAssetManifest(): Promise<void> {
  const response = await fetch(`${ASSETS}/manifest.json`);
  if (!response.ok) throw new Error(`manifest.json: HTTP ${response.status}`);
  manifest = (await response.json()) as AssetManifest;
}

/** URL of an asset by its path, e.g. `menu-0.png`, in the game's language. */
export const assetUrl = (relative: string) =>
  `${ASSETS}/${resolveAssetPath(manifest, language, relative)}`;

/** The .ART sheets of the original game. */
export const ART_SHEETS = [
  'battle',
  'council',
  'credits',
  'demo',
  'loading',
  'menu',
] as const;
export type ArtName = (typeof ART_SHEETS)[number];
export type Art = ArtLibrary<ArtName>;

export const loadArt = (): Promise<Art> =>
  ArtLibrary.load(assetUrl, ART_SHEETS);

/** A county .MAP (or BUILDING.MAP), as the asset pipeline copies it. */
export const mapUrl = (name: string) => assetUrl(`maps/${name}.map`);
