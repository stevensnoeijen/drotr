import path from 'path';

import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import checker from 'vite-plugin-checker';

export default defineConfig({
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
  ],
  test: {
    // Never scan nested git worktrees (agents keep theirs under .claude/worktrees);
    // they carry their own node_modules and pollute the run with duplicate
    // copies of tests and of React. rea-trial is a reference project with its
    // own toolchain.
    exclude: [
      ...configDefaults.exclude,
      'worktrees/**',
      '.claude/**',
      'rea-trial/**',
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
      reporter: ['text', 'lcov', 'html'],
    },
  },
});
