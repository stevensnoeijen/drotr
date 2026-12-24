import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5304);

/** Where the built app is served for the offline tests, under a base URL like GitHub Pages' one. */
const BUILD_PORT = PORT + 1;
const BUILD_BASE = '/vlad-tepes-dracula-web/';

const PHONE_TESTS = '**/*.touch.e2e.ts';
const BUILD_TESTS = '**/*.build.e2e.ts';

/** The battle renders with WebGL, which headless Chromium only has through the software rasteriser. */
const launchOptions = {
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
};

/**
 * End-to-end tests (`npm run test:e2e`). They run against the Vite dev server
 * because the battle's `window.__battle` hook only exists in dev builds, and
 * use the committed game assets in `public/assets`. Only the `*.build.e2e.ts`
 * ones run against a production build, which alone has the service worker.
 */
export default defineConfig({
  testDir: './test/e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  // The battle renders in software and the tests run side by side, so a runner can starve a page for a few
  // seconds: the default 5 s per assertion is too tight for that.
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      testIgnore: [PHONE_TESTS, BUILD_TESTS],
      use: { ...devices['Desktop Chrome'], launchOptions },
    },
    // A phone held sideways, with a touchscreen and no mouse.
    {
      name: 'phone',
      testMatch: PHONE_TESTS,
      use: { ...devices['Pixel 7 landscape'], launchOptions },
    },
    {
      name: 'build',
      testMatch: BUILD_TESTS,
      use: {
        ...devices['Desktop Chrome'],
        launchOptions,
        baseURL: `http://localhost:${BUILD_PORT}${BUILD_BASE}`,
      },
    },
  ],
  webServer: [
    {
      command: `npx vite --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}`,
      env: { VITE_TEST_SCENARIOS: 'true' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --outDir dist/e2e && npx vite preview --outDir dist/e2e --port ${BUILD_PORT} --strictPort`,
      url: `http://localhost:${BUILD_PORT}${BUILD_BASE}`,
      env: { BASE_URL: BUILD_BASE, VITE_TEST_SCENARIOS: 'false' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
