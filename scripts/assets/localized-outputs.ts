import fs from 'node:fs';
import path from 'node:path';

import type { AssetManifest } from '../../src/game/data/asset-manifest';

/** Language of the primary disc, the one every other release falls back to. */
export const PRIMARY_LANGUAGE = 'en';

/** Folder of the language-agnostic outputs, next to the `<lang>/` folders. */
export const SHARED_DIR = 'shared';

/** Where the built files go, and which of them are localized. */
export interface OutputPlan {
  /** Path under the output folder to its bytes. */
  files: Map<string, Buffer>;
  manifest: AssetManifest;
}

/**
 * Collects every output file the build produces, per CD language, and decides
 * which are language-agnostic: a path whose bytes are the same on every CD that
 * has it (or that only one CD has) is written once as `shared/<path>`; a
 * path whose bytes differ is localized and written as `<lang>/<path>`. A release
 * whose bytes equal the primary (English) disc's is left out, as the game
 * falls back to `en/<path>` for it.
 */
export class LocalizedOutputs {
  private readonly outputs = new Map<string, Map<string, Buffer>>();

  /** Adds the bytes of `relative` as `lang`'s CD produces them. */
  add(relative: string, lang: string, bytes: Buffer): void {
    let byLang = this.outputs.get(relative);
    if (!byLang) this.outputs.set(relative, (byLang = new Map()));
    byLang.set(lang, bytes);
  }

  /** Adds an output that does not depend on the CD language. */
  addShared(relative: string, bytes: Buffer): void {
    this.add(relative, PRIMARY_LANGUAGE, bytes);
  }

  /** Whether `relative` was added for any language. */
  has(relative: string): boolean {
    return this.outputs.has(relative);
  }

  /** The output paths, sorted. */
  paths(): string[] {
    return [...this.outputs.keys()].sort();
  }

  /** The files to write and the manifest of localized paths. */
  plan(): OutputPlan {
    const files = new Map<string, Buffer>();
    const localized: Record<string, string[]> = {};
    for (const relative of this.paths()) {
      const byLang = this.outputs.get(relative)!;
      const versions = [...byLang.values()];
      if (versions.every((bytes) => bytes.equals(versions[0]))) {
        files.set(`${SHARED_DIR}/${relative}`, versions[0]);
        continue;
      }
      const primary = byLang.get(PRIMARY_LANGUAGE);
      const langs = [...byLang.keys()]
        .filter(
          (lang) =>
            lang === PRIMARY_LANGUAGE ||
            !primary ||
            !byLang.get(lang)!.equals(primary)
        )
        .sort();
      for (const lang of langs)
        files.set(`${lang}/${relative}`, byLang.get(lang)!);
      localized[relative] = langs;
    }
    return { files, manifest: { localized } };
  }
}

/** The manifest file the game reads to resolve localized paths. */
export const MANIFEST_FILE = 'manifest.json';

/** Deterministic JSON, as every generated JSON file is written. */
export const jsonBytes = (value: unknown): Buffer =>
  Buffer.from(JSON.stringify(value, null, 1) + '\n');

/**
 * Replaces `out` with exactly the planned files and the manifest, so a re-run
 * leaves no stale files behind.
 */
export function writePlan(out: string, plan: OutputPlan): void {
  fs.rmSync(out, { recursive: true, force: true });
  const files = new Map(plan.files);
  files.set(MANIFEST_FILE, jsonBytes(plan.manifest));
  for (const [relative, bytes] of files) {
    const file = path.join(out, relative);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
  }
}

/** One line per run: how many outputs are shared, and the localized ones per language. */
export function summarize(plan: OutputPlan): string[] {
  const perLang = new Map<string, string[]>();
  for (const [relative, langs] of Object.entries(plan.manifest.localized)) {
    for (const lang of langs) {
      if (!perLang.has(lang)) perLang.set(lang, []);
      perLang.get(lang)!.push(relative);
    }
  }
  const localizedCount = Object.keys(plan.manifest.localized).length;
  const lines = [
    `${plan.files.size - [...perLang.values()].flat().length} shared outputs, ${localizedCount} localized`,
  ];
  for (const [lang, paths] of [...perLang].sort(([a], [b]) =>
    a.localeCompare(b)
  )) {
    lines.push(`localized ${lang} (${paths.length}): ${paths.join(', ')}`);
  }
  return lines;
}
