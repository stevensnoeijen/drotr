import { useState } from 'react';

import type { Rect } from '~/engine/assets/art-library';

import { audio, SFX } from '../audio/sounds';
import type { Art, ArtName } from '../data/assets';
import { ArtImage } from './art-image';

/** Button using the original normal/hover images (FUN_0045db60: position, two source rects, hotkey). */
export function ArtButton({
  art,
  sheet,
  x,
  y,
  normal,
  hover,
  onClick,
  disabled,
  title,
  sound = SFX.menuClick,
}: {
  art: Art;
  sheet: ArtName;
  x: number;
  y: number;
  normal: Rect;
  hover?: Rect;
  onClick?: () => void;
  disabled?: boolean;
  title?: string;
  /** null: the click plays nothing here, the handler plays its own sound when it acts. */
  sound?: number | null;
}) {
  const [over, setOver] = useState(false);
  return (
    <div
      onMouseEnter={() => setOver(true)}
      onMouseLeave={() => setOver(false)}
      title={title}
    >
      <ArtImage
        art={art}
        sheet={sheet}
        src={over && hover && !disabled ? hover : normal}
        x={x}
        y={y}
        onClick={
          disabled
            ? undefined
            : () => {
                if (sound !== null) audio.play(sound);
                onClick?.();
              }
        }
        style={disabled ? { opacity: 0.45 } : undefined}
      />
    </div>
  );
}
