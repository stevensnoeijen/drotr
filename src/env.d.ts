/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" in PR preview builds: shows the Load screen's test scenarios. */
  readonly VITE_TEST_SCENARIOS?: string;
}

/** Short git hash of the build, from `vite.config.ts` ("unknown" without git). */
declare const __BUILD_GIT_HASH__: string;
/** Local build date and time, "YYYY-MM-DD HH:MM", from `vite.config.ts`. */
declare const __BUILD_TIME__: string;
