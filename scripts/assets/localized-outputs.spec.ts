import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
  LocalizedOutputs,
  MANIFEST_FILE,
  summarize,
  writePlan,
} from './localized-outputs';

const b = (text: string) => Buffer.from(text);
const texts = (files: Map<string, Buffer>) =>
  Object.fromEntries([...files].map(([k, v]) => [k, v.toString()]));

describe('LocalizedOutputs', () => {
  it('writes an output that is the same on every CD once, under shared/', () => {
    const outputs = new LocalizedOutputs();
    outputs.add('maps/fagaras.map', 'en', b('map'));
    outputs.add('maps/fagaras.map', 'nl', b('map'));
    const plan = outputs.plan();
    expect(texts(plan.files)).toEqual({ 'shared/maps/fagaras.map': 'map' });
    expect(plan.manifest).toEqual({ localized: {} });
  });

  it('treats an output only one CD has as shared', () => {
    const outputs = new LocalizedOutputs();
    outputs.add('demo-0.png', 'en', b('demo'));
    outputs.add('cinema/end.webm', 'nl', b('end'));
    expect(texts(outputs.plan().files)).toEqual({
      'shared/cinema/end.webm': 'end',
      'shared/demo-0.png': 'demo',
    });
  });

  it('writes an output that differs per language and lists it in the manifest', () => {
    const outputs = new LocalizedOutputs();
    outputs.add('menu-0.png', 'en', b('menu en'));
    outputs.add('menu-0.png', 'nl', b('menu nl'));
    const plan = outputs.plan();
    expect(texts(plan.files)).toEqual({
      'en/menu-0.png': 'menu en',
      'nl/menu-0.png': 'menu nl',
    });
    expect(plan.manifest).toEqual({
      localized: { 'menu-0.png': ['en', 'nl'] },
    });
  });

  it('leaves out a release that matches English, which falls back to en/', () => {
    const outputs = new LocalizedOutputs();
    outputs.add('menu-0.png', 'en', b('menu en'));
    outputs.add('menu-0.png', 'de', b('menu en'));
    outputs.add('menu-0.png', 'nl', b('menu nl'));
    const plan = outputs.plan();
    expect([...plan.files.keys()]).toEqual(['en/menu-0.png', 'nl/menu-0.png']);
    expect(plan.manifest.localized['menu-0.png']).toEqual(['en', 'nl']);
  });

  it('keeps the shared outputs when a third CD only adds localized ones', () => {
    const outputs = new LocalizedOutputs();
    for (const lang of ['en', 'nl', 'de']) {
      outputs.add('maps/fagaras.map', lang, b('map'));
      outputs.add('menu-0.png', lang, b(`menu ${lang}`));
    }
    expect([...outputs.plan().files.keys()].sort()).toEqual([
      'de/menu-0.png',
      'en/menu-0.png',
      'nl/menu-0.png',
      'shared/maps/fagaras.map',
    ]);
  });

  it('summarizes the shared count and the localized outputs per language', () => {
    const outputs = new LocalizedOutputs();
    outputs.addShared('gamedata.json', b('{}'));
    outputs.add('menu-0.png', 'en', b('en'));
    outputs.add('menu-0.png', 'nl', b('nl'));
    expect(summarize(outputs.plan())).toEqual([
      '1 shared outputs, 1 localized',
      'localized en (1): menu-0.png',
      'localized nl (1): menu-0.png',
    ]);
  });
});

describe('writePlan', () => {
  let out: string | undefined;
  afterEach(() => out && fs.rmSync(out, { recursive: true, force: true }));

  it('replaces the folder with the planned files and the manifest', () => {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'vlad-tepes-dracula-web-out-'));
    fs.writeFileSync(path.join(out, 'stale.png'), 'old');
    const outputs = new LocalizedOutputs();
    outputs.add('audio/council/00.wav', 'en', b('en'));
    outputs.add('audio/council/00.wav', 'nl', b('nl'));
    writePlan(out, outputs.plan());
    expect(fs.existsSync(path.join(out, 'stale.png'))).toBe(false);
    expect(
      fs.readFileSync(path.join(out, 'nl/audio/council/00.wav'), 'utf8')
    ).toBe('nl');
    expect(
      JSON.parse(fs.readFileSync(path.join(out, MANIFEST_FILE), 'utf8'))
    ).toEqual({ localized: { 'audio/council/00.wav': ['en', 'nl'] } });
  });
});
