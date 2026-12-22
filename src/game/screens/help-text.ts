import { t } from '../i18n';

/** The help sections in the order of the EXE's tables (0x46bc80 for the battle, 0x46be98 for the council). */
const SECTIONS = {
  battle: [
    'navigate',
    'defaultActions',
    'buttons',
    'select',
    'group',
    'map',
    'miscellaneous',
    'screenshots',
  ],
  council: [
    'navigate',
    'mainScreen',
    'training',
    'movements',
    'constructions',
    'information',
    'administration',
    'spies',
    'screenshots',
  ],
} as const;

/**
 * Every line of a help screen, blank ones included: 134 for the battle's and 181 for the council's in the
 * English edition. The catalog keeps each section's blank lines, those before the next heading too.
 */
export const helpScreenLines = (kind: 'battle' | 'council'): string[] =>
  SECTIONS[kind].flatMap((section) =>
    t(`help.${kind}.${section}` as 'help.battle.navigate').split('\n')
  );
