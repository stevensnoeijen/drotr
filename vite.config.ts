import path from 'path';
import { execSync } from 'child_process';

import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import checker from 'vite-plugin-checker';

import { offlinePlugin } from './scripts/offline/offline-plugin.ts';

// The short hash of the commit being built, or "unknown" where git is missing
// (e.g. a source tarball), so the build still works.
function gitHash(): string {
  try {
    return execSync('git rev-parse --short HEAD', {
      cwd: import.meta.dirname,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    return 'unknown';
  }
}

// Local build time as "YYYY-MM-DD HH:MM".
function buildTime(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export default defineConfig({
  // Shown on the main menu so a screenshot or bug report says which build it is.
  define: {
    __BUILD_GIT_HASH__: JSON.stringify(gitHash()),
    __BUILD_TIME__: JSON.stringify(buildTime(new Date())),
  },
  // Deploy targets (e.g. GitHub Pages) set BASE_URL to the subpath the app
  // is served from; local dev/build defaults to the site root.
  base: process.env.BASE_URL ?? '/',
  resolve: {
    alias: {
      '~': path.resolve(import.meta.dirname, './src'),
    },
  },
  plugins: [
    react(),
    checker({
      typescript: true,
    }),
    offlinePlugin(),
  ],
  test: {
    // Never scan nested git worktrees (agents keep theirs under .claude/worktrees);
    // they carry their own node_modules and pollute the run with duplicate
    // copies of tests and of React.
    exclude: [
      ...configDefaults.exclude,
      'worktrees/**',
      '.claude/**',
      'test/**',
    ],
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    reporters: ['default', 'junit'],
    outputFile: {
      junit: './junit.xml',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html', 'json-summary', 'json'],
      reportOnFailure: true,
    },
  },
});
