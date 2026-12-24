import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 5304);

const PHONE_TESTS = '**/*.touch.e2e.ts';

/** The battle renders with WebGL, which headless Chromium only has through the software rasteriser. */
const launchOptions = {
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'],
};

/**
 * End-to-end tests (`npm run test:e2e`). They run against the Vite dev server
 * because the battle's `window.__battle` hook only exists in dev builds, and
 * use the committed game assets in `public/assets`.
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
      testIgnore: PHONE_TESTS,
      use: { ...devices['Desktop Chrome'], launchOptions },
    },
    // A phone held sideways, with a touchscreen and no mouse.
    {
      name: 'phone',
      testMatch: PHONE_TESTS,
      use: { ...devices['Pixel 7 landscape'], launchOptions },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    env: { VITE_TEST_SCENARIOS: 'true' },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
