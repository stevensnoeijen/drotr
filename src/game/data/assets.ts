import { ArtLibrary } from '~/engine/assets/art-library';

/** Where `npm run assets` puts the decoded CD data, under the app's base URL. */
export const ASSETS = `${import.meta.env.BASE_URL}assets`;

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

export const loadArt = (): Promise<Art> => ArtLibrary.load(ASSETS, ART_SHEETS);

/** A county .MAP (or BUILDING.MAP), as the asset pipeline copies it. */
export const mapUrl = (name: string) => `${ASSETS}/maps/${name}.map`;
