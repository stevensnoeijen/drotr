import type { UnitEntity } from '~/engine/units/entity';

import type { Kind } from '../data/gamedata';

/** A unit on a Dracula battlefield: the engine's unit plus the game's own fields. */
export interface BattleEntity extends UnitEntity {
  /** Unit kind (index into the EXE unit tables); also its sprite type (FUN_00454f20). */
  kind?: Kind;
  /**
   * "Your soldiers can become veterans if they are good fighters" (help
   * text): a veteran fights with the upgraded column of the unit tables.
   */
  veteran?: boolean;
  /** A juggernaut sent to break this enemy gate (index into the battle's gates). */
  ram?: number;
}
