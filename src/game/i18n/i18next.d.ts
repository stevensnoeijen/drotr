import 'i18next';

import type en from './en.json';

/**
 * Types `t()` by the English catalog: a key it does not have fails
 * `npm run typecheck`. Every other catalog has the same keys (or fewer, and
 * falls back to English).
 */
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
    returnNull: false;
  }
}
