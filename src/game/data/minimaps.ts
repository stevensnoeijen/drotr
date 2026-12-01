import { rect, type Rect } from '~/engine/assets/art-library';

/**
 * A county's own 128x128 minimap in COUNCIL.ART (rect table DAT_00750a38 in
 * FUN_00431fc2): counties 0..9 in two rows of five, 10 and 11 further down.
 */
export const minimapRect = (county: number): Rect =>
  county < 10
    ? rect(
        (county % 5) * 128,
        county < 5 ? 0x96a : 0x9ea,
        (county % 5) * 128 + 128,
        county < 5 ? 0x9ea : 0xa6a
      )
    : rect((county - 10) * 128, 0xc6e, (county - 10) * 128 + 128, 0xcee);
