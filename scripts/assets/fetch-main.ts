/**
 * `npm run assets:fetch`: downloads the original CDs (release in `.cd-release`
 * of the private CD repo) with your `gh` auth and unzips them into `.cd-en/` and
 * `.cd-nl/`. `DROTR_CD_DIR` moves the primary disc.
 */
import path from 'node:path';

import { fetchCds } from './fetch-cd';

try {
  fetchCds(path.resolve(import.meta.dirname, '../..'));
} catch (error) {
  console.error(
    `assets:fetch: ${error instanceof Error ? error.message : String(error)}`
  );
  process.exitCode = 1;
}
