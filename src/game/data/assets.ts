import { ArtLibrary } from '~/engine/assets/art-library';

import {
  FALLBACK_LANGUAGE,
  resolveAssetPath,
  type AssetManifest,
} from './asset-manifest';

/** Where `npm run assets` puts the decoded CD data, under the app's base URL. */
export const ASSETS = `${import.meta.env.BASE_URL}assets`;

/** The language the localized assets (art with text, voices, the intro) are loaded in. */
let language = FALLBACK_LANGUAGE;

/** Switches the localized assets to `lang`; assets without a copy for it stay English. */
export function setAssetLanguage(lang: string): void {
  language = lang;
}

/** The language the localized assets load in now. */
export const assetLanguage = (): string => language;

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
