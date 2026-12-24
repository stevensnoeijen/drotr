import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  cdFolders,
  cdLanguages,
  findCaseInsensitive,
  listOnCds,
  sameFolderDuplicates,
} from './cd-folders';

describe('CD folders', () => {
  let root: string;
  const touch = (relative: string) => {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, relative);
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'vlad-tepes-dracula-web-cd-'));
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

  it('lets DRACULA_CD_DIR point the primary disc elsewhere', () => {
    const elsewhere = path.join(root, '.cd-nl');
    expect(cdFolders(root, { DRACULA_CD_DIR: elsewhere })).toEqual({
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

  it('finds language releases that are symlinks to the disc', () => {
    const elsewhere = fs.mkdtempSync(path.join(os.tmpdir(), 'vlad-tepes-dracula-web-cd-de-'));
    try {
      fs.symlinkSync(elsewhere, path.join(root, '.cd-fr'));
      expect(cdFolders(root, {}).others).toContain(path.join(root, '.cd-fr'));
    } finally {
      fs.rmSync(elsewhere, { recursive: true, force: true });
    }
  });

  it('names each disc by its language, the primary one English', () => {
    expect(cdLanguages(cdFolders(root, {}))).toEqual([
      { lang: 'en', dir: path.join(root, '.cd') },
      { lang: 'de', dir: path.join(root, '.cd-de') },
      { lang: 'nl', dir: path.join(root, '.cd-nl') },
    ]);
  });

  it('lists a folder’s files across the discs, whatever their casing', () => {
    expect(listOnCds(cdLanguages(cdFolders(root, {})), 'cinema')).toEqual([
      'INTRO.CIN',
      'STRONG.CIN',
    ]);
  });

  it('finds copies within a folder, keeping the name without a (n) suffix', () => {
    const dir = path.join(root, '.cd-nl/Counties');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Tirgo(1).map'), 'tirgo');
    fs.writeFileSync(path.join(dir, 'Tirgo.map'), 'tirgo');
    fs.writeFileSync(path.join(dir, 'Arges.map'), 'arges');
    fs.writeFileSync(path.join(dir, 'Brasov.map'), 'same');
    fs.writeFileSync(path.join(dir, 'Braila.map'), 'same');
    expect(sameFolderDuplicates(dir)).toEqual(
      new Map([
        ['TIRGO(1).MAP', 'TIRGO.MAP'],
        ['BRASOV.MAP', 'BRAILA.MAP'],
      ])
    );
  });
});
