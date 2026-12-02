import type { UnitEvent } from '~/engine/units/systems';

import { SFX } from '../audio/sounds';

/**
 * The sound of a combat event (FUN_00459ee0 melee, FUN_0045a520 ranged):
 * a random clash for melee, the weapon's shot for ranged units; a cannon
 * very rarely bursts. No death sound was found in the EXE, and a shot
 * landing plays none here.
 */
export function combatSound(
  ev: UnitEvent,
  rand: () => number = Math.random
): number | undefined {
  if (ev.kind === 'death' || ev.kind === 'land') return undefined;
  if (ev.kind === 'melee') {
    return SFX.melee[Math.floor(rand() * SFX.melee.length)];
  }
  switch (ev.type) {
    case 6:
      return SFX.catapultFire;
    case 7:
      return rand() < 0.001 ? SFX.cannonExplode : SFX.cannonFire;
    case 5:
      return SFX.juggernaut;
    default:
      return SFX.bowFire[Math.floor(rand() * 2)];
  }
}
