import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { cdFolders, findCaseInsensitive, findOnCds } from './cd-folders';

describe('CD folders', () => {
  let root: string;
  const touch = (relative: string) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, relative);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'drotr-cd-'));
    touch('.cd/CINEMA/INTRO.CIN');
    touch('.cd-nl/Cinema/Intro.cin');
    touch('.cd-nl/Cinema/Strong.cin');
    touch('.cd-de/Cinema/Strong.cin');
    touch('.cdx/ignored');
  });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

  it('uses .cd as the primary disc and lists the language releases', () => {
    expect(cdFolders(root, {})).toEqual({
      primary: path.join(root, '.cd'),
      others: [path.join(root, '.cd-de'), path.join(root, '.cd-nl')],
    });
  });

  it('prefers .cd-en as the primary disc and leaves it out of the releases', () => {
    touch('.cd-en/CINEMA/INTRO.CIN');
    expect(cdFolders(root, {})).toEqual({
      primary: path.join(root, '.cd-en'),
      others: [path.join(root, '.cd-de'), path.join(root, '.cd-nl')],
    });
  });

  it('lets DROTR_CD_DIR point the primary disc elsewhere', () => {
    const elsewhere = path.join(root, '.cd-nl');
    expect(cdFolders(root, { DROTR_CD_DIR: elsewhere })).toEqual({
      primary: elsewhere,
      others: [path.join(root, '.cd-de')],
    });
  });

  it('finds files whatever the disc’s casing', () => {
    expect(
      findCaseInsensitive(path.join(root, '.cd-nl'), 'CINEMA/STRONG.CIN')
    ).toBe(path.join(root, '.cd-nl/Cinema/Strong.cin'));
    expect(
      findCaseInsensitive(path.join(root, '.cd'), 'cinema/missing.cin')
    ).toBeUndefined();
    expect(findCaseInsensitive(path.join(root, 'nope'), 'a')).toBeUndefined();
  });

  it('prefers the primary disc, then the other releases in order', () => {
    const folders = cdFolders(root, {});
    expect(findOnCds(folders, 'Cinema/Intro.cin')?.folder).toBe(
      path.join(root, '.cd')
    );
    expect(findOnCds(folders, 'Cinema/Strong.cin')).toEqual({
      path: path.join(root, '.cd-de/Cinema/Strong.cin'),
      folder: path.join(root, '.cd-de'),
    });
    expect(findOnCds(folders, 'Cinema/End.cin')).toBeUndefined();
  });
});
