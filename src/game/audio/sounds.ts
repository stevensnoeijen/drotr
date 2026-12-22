/**
 * Sound and music, as the EXE does it:
 * - effects: 93 WAVs loaded in a fixed order by FUN_00424400 (id = index in
 *   sound-ids.json), played plainly (FUN_00424b90 / FUN_00424dd0) or
 *   positioned on the battle map (FUN_00424ca0 / FUN_00424bb0);
 * - music: CD audio tracks via MCI ("play cdaudio from N to N+1"): menu 2
 *   (FUN_00423ae0), council 5, 6 or 8, the next at each opening
 *   (FUN_00423b10), battles by
 *   county (FUN_00423bb0), track 7 from the menu input routine (credits here),
 *   which unlike the others is not replayed when it ends.
 * Volumes come from the Options sliders SFX (index 0) and CD-Audio (index 1),
 * like DRACULA.CFG.
 */
import { AudioManager } from '~/engine/media/audio';

import { assetUrl } from '../data/assets';
import type { Screen } from '../screens/screen';

export const SFX = {
  menuHover: 0x39,
  menuBack: 0x3c,
  menuClick: 0x53,
  newGame: 0x3b,
  continueGame: 0x3a,
  councilButton: 0x29,
  endWeek: 0x14,
  /** Formation walking switched on or off, by Space or the panel (FUN_0044ba30). */
  formationToggle: 0x14,
  trainCancel: 0x20,
  trainCancelOther: 8,
  /** Armament / architecture upgrade paid, and an upgrade called off (FUN_004335f5). */
  upgradeArmament: 0x24,
  upgradeArchitecture: 0x23,
  upgradeCancel: 0x25,
  bowFire: [0x2b, 0x2c],
  /** Battle/29, a wooden thud (FUN_0045a520). Its Dutch file is a voice line, so the assets use the English one. */
  catapultFire: 0x42,
  cannonFire: 0x2a,
  cannonExplode: 0x48,
  juggernaut: 0x4a,
  melee: [0x39, 0x3a, 0x3b, 0x3c, 0x3d, 0x3e],
  buildingHit: 0x38,
  /** A wall, tower or gate tile comes down, and a juggernaut is through a gate (FUN_00410eb0, FUN_00455c10). */
  buildingCollapse: 0x56,
  gateBroken: 0x49,
  gate: 0x3f,
  /** Troops sent from the council's Movements tab (FUN_00440107): on a county not ours, and on one of ours. */
  troopsAttack: 0,
  troopsMarch: 0x10,
  /** A county of ours opened for a visit from the council (Council/16, FUN_004496c9). */
  visitCounty: 0xe,
  /** The last unit of a move called back, so its arrow goes away (FUN_00440207). */
  moveArrowGone: 0xf,
} as const;

/** Training voice per unit kind (FUN_00433192). */
export const TRAIN_VOICE: Record<number, number> = {
  0: 0x21,
  1: 0x1d,
  3: 0x1e,
  5: 7,
  6: 4,
  7: 3,
  8: 0x1f,
};

/**
 * Acknowledgement when a single selected unit gets a move/attack order, per
 * unit type (FUN_00459970, called only from the order handlers FUN_0044b430 /
 * FUN_0044b830 when one unit is selected).
 */
export function orderVoice(type: number, rand = Math.random): number {
  const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  switch (type) {
    case 1:
      return pick([0x4b, 0x4c, 0x4f, 0x51]);
    case 3:
      return pick([0x43, 0x44, 0x45, 0x46, 0x41, 0x47]);
    case 5:
      return 0x5a;
    case 6:
      return 0x57;
    case 7:
      return 0x58;
    default:
      return pick([0x4d, 0x4e, 0x50, 0x52]);
  }
}

/** Several units selected: one of 15 voices at random, not positioned (FUN_0044b730). */
export const GROUP_ORDER_VOICES = [
  0x43, 0x44, 0x45, 0x46, 0x47, 0x5a, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f, 0x50, 0x51,
  0x52, 0x59,
];

/** CD track for a battle in county `c` (FUN_00423bb0 switch). */
export const battleTrack = (c: number) =>
  [0, 3, 8].includes(c) ? 3 : [1, 2, 4, 10].includes(c) ? 4 : 2;
export const COUNCIL_TRACKS = [5, 6, 8];

/**
 * Counts the council's openings: each one plays the next of 5, 6, 8 and
 * repeats it (FUN_00423b10, called from the council's set-up FUN_0043c9b0;
 * the counter DAT_006f0898 starts at 0 and is not saved). The returned
 * function takes every screen shown, in order, and gives the number of the
 * council's current or last opening, from 0; showing the council again
 * without leaving it in between counts once.
 */
export function councilVisits(): (screen: Screen) => number {
  let last: Screen | undefined;
  let visit = -1;
  return (screen) => {
    if (screen === 'council' && last !== 'council') visit++;
    last = screen;
    return Math.max(visit, 0);
  };
}

/** CD tracks to play, over and over unless `once`. */
export interface Music {
  tracks: number[];
  once?: boolean;
}

/**
 * The music for the screen shown, or null for silence: the intro video and
 * the films (mode 4, FUN_00423460) bring their own sound, so a film stops the
 * music of the screen behind it and the council's music only starts once the
 * film is over. The council plays one track for its `councilVisit`-th
 * opening (see `councilVisits`). Every track repeats when it ends except the credits' track 7
 * (the MM_MCINOTIFY handler at 0x41d317 replays tracks 2..6 and 8 only).
 */
export function musicFor(
  screen: Screen,
  filmPlaying: boolean,
  battleCounty?: number,
  councilVisit = 0
): Music | null {
  if (filmPlaying || screen === 'intro') return null;
  if (screen === 'credits') return { tracks: [7], once: true };
  if (screen === 'council')
    return { tracks: [COUNCIL_TRACKS[councilVisit % COUNCIL_TRACKS.length]] };
  if (screen === 'battle' && battleCounty !== undefined)
    return { tracks: [battleTrack(battleCounty)] };
  return { tracks: [2] };
}

/**
 * The game's sounds: `audio/<dir>/<nn>.wav` by sound id, and ripped music tracks if any. The two JSON
 * catalogs are resolved before the manifest loads, which is fine as the build always writes them shared.
 */
export const audio = new AudioManager({
  soundsUrl: assetUrl('sound-ids.json'),
  soundUrl: (name) => {
    const [dir, n] = name.split('/');
    return assetUrl(`audio/${dir.toLowerCase()}/${n}.wav`);
  },
  tracksUrl: assetUrl('music/tracks.json'),
  trackUrl: (t) => assetUrl(`music/track${String(t).padStart(2, '0')}.ogg`),
});

if (import.meta.env.DEV) {
  // Dev-only hook for checks in the browser console.
  (window as unknown as { __audio: AudioManager }).__audio = audio;
}
