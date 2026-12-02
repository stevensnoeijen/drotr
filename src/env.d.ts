/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" in PR preview builds: shows the Load screen's test scenarios. */
  readonly VITE_TEST_SCENARIOS?: string;
}
