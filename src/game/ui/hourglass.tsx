import { rect } from '~/engine/assets/art-library';

import type { Art } from '../data/assets';
import { ArtImage } from './art-image';

/** The hourglass's size, and the number of steps its sand runs in. */
export const HOURGLASS = { w: 17, h: 31, steps: 7 } as const;

/**
 * Sand running through COUNCIL.ART's hourglass, as for a unit in training
 * (FUN_00434725, which draws it at (0x48, row top - 1)): the empty hourglass
 * (17x31) and two strips of sand, the top one shrinking and the bottom one
 * growing over 8 steps as `progress` goes from 0 to 1.
 */
export function Hourglass({
  art,
  x,
  y,
  progress,
}: {
  art: Art;
  x: number;
  y: number;
  progress: number;
}) {
  const sand = Math.max(
    0,
    Math.min(HOURGLASS.steps, Math.floor(progress * HOURGLASS.steps))
  );
  const at = { pointerEvents: 'none' } as const;
  return (
    <>
      <ArtImage
        art={art}
        sheet="council"
        src={rect(0x221, 0x689, 0x232, 0x6a8)}
        x={x}
        y={y}
        style={at}
      />
      {sand < HOURGLASS.steps && (
        <ArtImage
          art={art}
          sheet="council"
          src={rect(0x210, 0x692 + sand, 0x221, 0x699)}
          x={x}
          y={y + 9 + sand}
          style={at}
        />
      )}
      {sand > 0 && (
        <ArtImage
          art={art}
          sheet="council"
          src={rect(0x210, 0x6a3 - sand, 0x221, 0x6a3)}
          x={x}
          y={y + 0x1a - sand}
          style={at}
        />
      )}
    </>
  );
}
