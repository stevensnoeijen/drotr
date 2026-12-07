/**
 * `assets/manifest.json`, written by `npm run assets`: the asset paths that
 * differ per CD language, each with the languages that have their own copy
 * under `<lang>/<path>`. Every other asset is the same on all CDs and lives
 * in `shared/<path>`.
 */
export interface AssetManifest {
  localized: Record<string, string[]>;
}

/** Language of the primary (English) disc, the fallback for every localized asset. */
export const FALLBACK_LANGUAGE = 'en';

/** Folder of the assets that are the same on every CD. */
export const SHARED_DIR = 'shared';

/**
 * Where `relative` lives for `language`: `<language>/<path>` if that release
 * has its own copy, else the English `en/<path>`, else `shared/<path>`.
 */
export function resolveAssetPath(
  manifest: AssetManifest,
  language: string,
  relative: string
): string {
  const langs = manifest.localized[relative];
  if (!langs) return `${SHARED_DIR}/${relative}`;
  if (langs.includes(language)) return `${language}/${relative}`;
  if (langs.includes(FALLBACK_LANGUAGE))
    return `${FALLBACK_LANGUAGE}/${relative}`;
  return `${SHARED_DIR}/${relative}`;
}
