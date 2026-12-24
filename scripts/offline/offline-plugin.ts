import path from 'path';

import { build, type Plugin, type ResolvedConfig } from 'vite';

import { precacheList, WORKER_FILE } from './precache-list.ts';

/**
 * Builds the service worker beside the app, once the app's files are written
 * and can be listed for it. A build with the test scenarios (a PR preview)
 * gets none: a kept copy would hide its next version.
 */
export function offlinePlugin(): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'offline',
    apply: 'build',
    configResolved(resolved) {
      config = resolved;
    },
    async closeBundle() {
      if (config.env.VITE_TEST_SCENARIOS === 'true') return;
      const outDir = path.resolve(config.root, config.build.outDir);
      const list = precacheList(outDir, path.join(config.publicDir, 'assets'));
      await build({
        configFile: false,
        root: config.root,
        publicDir: false,
        logLevel: 'warn',
        define: { __PRECACHE__: JSON.stringify(list) },
        build: {
          outDir,
          emptyOutDir: false,
          lib: {
            entry: path.join(
              config.root,
              'src/engine/offline/service-worker.ts'
            ),
            formats: ['iife'],
            name: 'serviceWorker',
            fileName: () => WORKER_FILE,
          },
        },
      });
    },
  };
}
