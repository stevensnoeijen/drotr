/**
 * Whether the test scenarios are part of this run: only where the build or
 * dev server was started with `VITE_TEST_SCENARIOS=true` (`npm run dev:test`,
 * PR previews). The production build leaves it unset.
 *
 * Code that loads the scenarios must gate its dynamic `import()` on the
 * inline `import.meta.env.VITE_TEST_SCENARIOS === 'true'`, not on this
 * function, so the bundler can drop the scenarios from the production build.
 */
export const testScenariosEnabled = (
  env: { VITE_TEST_SCENARIOS?: string } = import.meta.env
): boolean => env.VITE_TEST_SCENARIOS === 'true';
