import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { precacheList } from './precache-list';

describe('precacheList', () => {
  let dir: string;
  const write = (file: string, text = file) => {
    const full = path.join(dir, file);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, text);
  };
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'precache-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('splits the build into the shell and the decoded assets, without the worker itself', () => {
    const game = ['manifest.json', 'en/menu-0.png', 'shared/maps/a.map'];
    for (const f of game) {
      write(`public/assets/${f}`);
      write(`dist/assets/${f}`);
    }
    const shell = ['assets/index-abc.js', 'fonts/f.woff2', 'index.html'];
    for (const f of [...shell, 'sw.js']) write(`dist/${f}`);
    const list = precacheList(
      path.join(dir, 'dist'),
      path.join(dir, 'public/assets')
    );
    expect(list.shell.map((f) => f.path)).toEqual(shell);
    expect(list.assets.map((f) => f.path).sort()).toEqual(
      game.map((f) => `assets/${f}`).sort()
    );
  });

  it('gives each file its size and integrity', () => {
    write('dist/index.html', 'héllo');
    write('public/assets/manifest.json');
    const digest = createHash('sha256').update('héllo').digest('base64');
    expect(
      precacheList(path.join(dir, 'dist'), path.join(dir, 'public/assets'))
    ).toEqual({
      shell: [{ path: 'index.html', integrity: `sha256-${digest}`, size: 6 }],
      assets: [],
    });
  });
});
